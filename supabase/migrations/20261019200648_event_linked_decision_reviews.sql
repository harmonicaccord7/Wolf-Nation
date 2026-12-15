-- Private event context and one append-only personal review per frozen scenario.
-- Apply only as part of the checked application release, never to impersonate an editor.
alter table public.decision_scenarios
  add column event_id uuid references public.economic_events(id),
  add column event_revision text,
  add column event_reference jsonb,
  add constraint decision_scenario_event_pair check ((event_id is null)=(event_reference is null) and (event_id is null)=(event_revision is null));
create index decision_scenarios_event on public.decision_scenarios(event_id) where event_id is not null;
grant insert(event_id,event_revision) on public.decision_scenarios to authenticated;

create function public.pin_decision_scenario_event()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare e public.economic_events%rowtype; expected_provider text; expected_source text; review_at timestamptz;
begin
  if auth.uid() is null or new.profile_id is distinct from auth.uid() then
    raise exception 'scenario_owner_required' using errcode='42501';
  end if;
  -- The original pin trigger runs first and preserves the complete old record.
  -- Repeated saves must not depend on a subsequently changed calendar.
  if exists(select 1 from public.decision_scenarios where profile_id=new.profile_id and save_key=new.save_key) then return new; end if;
  new.event_reference:=null;
  if new.event_id is null then return new; end if;
  select * into e from public.economic_events where id=new.event_id;
  if not found then raise exception 'event_unavailable'; end if;
  expected_provider:=case when e.kind in ('cpi','ppi','payrolls') then 'BLS' when e.kind in ('pce','gdp') then 'BEA' when e.kind='fomc' then 'Federal Reserve' end;
  expected_source:=case expected_provider when 'BLS' then 'https://www.bls.gov/schedule/news_release/bls.ics' when 'BEA' then 'https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics' when 'Federal Reserve' then 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm' end;
  if expected_provider is null or e.provider is distinct from expected_provider or e.source_url is distinct from expected_source
    or new.event_revision is distinct from (floor(extract(epoch from e.scheduled_at)*1000)::bigint::text||':'||e.date_precision||':'||e.provider_sequence::text)
    or e.status is distinct from 'scheduled' or e.scheduled_at is null or e.scheduled_at<=now()
    or e.checked_at is null or e.checked_at>now() or e.checked_at<now()-interval '8 hours'
    or e.date_precision is null or e.date_precision not in ('minute','date')
    or e.provider_sequence is null or e.provider_sequence<0
    or e.title is null or length(btrim(e.title)) not between 1 and 240 or e.title ~ '[[:cntrl:]]'
    or e.slug is null or e.slug !~ '^[a-z0-9][a-z0-9-]{0,119}$' or e.slug not like e.kind||'-%'
    then raise exception 'event_unavailable'; end if;
  review_at:=to_timestamp(ceil((extract(epoch from e.scheduled_at)+86400)/86400)*86400);
  new.event_reference:=jsonb_build_object('id',e.id,'slug',e.slug,'kind',e.kind,'title',e.title,
    'scheduledAt',e.scheduled_at,'precision',e.date_precision,'provider',e.provider,'sourceUrl',e.source_url,
    'checkedAt',e.checked_at,'sequence',e.provider_sequence,'reviewAt',review_at);
  return new;
end $$;
revoke all on function public.pin_decision_scenario_event() from public,anon,authenticated,service_role;
create trigger pin_decision_scenario_event before insert on public.decision_scenarios
  for each row execute function public.pin_decision_scenario_event();

create table public.decision_scenario_reviews (
  scenario_id uuid primary key references public.decision_scenarios(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  note text not null check (note=btrim(note) and note ~ '[^[:space:]]' and length(note) between 1 and 2000 and note !~ '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]'),
  created_at timestamptz not null default now()
);
create index decision_scenario_reviews_owner on public.decision_scenario_reviews(profile_id);
alter table public.decision_scenario_reviews enable row level security;
revoke all on public.decision_scenario_reviews from public,anon,authenticated,service_role;
grant select on public.decision_scenario_reviews to authenticated;
grant insert(scenario_id,profile_id,note) on public.decision_scenario_reviews to authenticated;
create policy decision_reviews_own_read on public.decision_scenario_reviews for select to authenticated using ((select auth.uid())=profile_id);
create policy decision_reviews_own_create on public.decision_scenario_reviews for insert to authenticated with check ((select auth.uid())=profile_id);

create function public.pin_decision_scenario_review()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare plan public.decision_scenarios%rowtype;
begin
  if auth.uid() is null or new.profile_id is distinct from auth.uid() then
    raise exception 'scenario_owner_required' using errcode='42501';
  end if;
  select * into plan from public.decision_scenarios where id=new.scenario_id and profile_id=new.profile_id;
  if not found or plan.event_reference is null then raise exception 'review_plan_required' using errcode='23514'; end if;
  if now()<(plan.event_reference->>'reviewAt')::timestamptz then raise exception 'review_not_due' using errcode='23514'; end if;
  new.created_at:=now();
  new.note:=btrim(new.note);
  return new;
end $$;
revoke all on function public.pin_decision_scenario_review() from public,anon,authenticated,service_role;
create trigger pin_decision_scenario_review before insert on public.decision_scenario_reviews
  for each row execute function public.pin_decision_scenario_review();
comment on table public.decision_scenario_reviews is 'One immutable owner-written observation per event-linked scenario after its fixed journal reminder. User notes, not verified results, predictions, trade fills or public editorial content. Removal follows deliberate deletion of the parent scenario.';
