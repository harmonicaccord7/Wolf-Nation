import assert from 'node:assert/strict'
import fs from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { storedDecisionEvent, decisionEvent, eventReviewAt, eventRevision, decisionReview, reviewNote } from '../lib/tools/decision-events.ts'
import { parseScenarioDraft, savedScenario } from '../lib/tools/decision-scenarios.ts'

const owner='11111111-1111-1111-1111-111111111111',other='22222222-2222-2222-2222-222222222222'
const eventId='eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'
const now='2026-10-19T08:00:00Z',scheduled='2026-10-20T12:30:00Z'
const input={price:100,budget:1000,feePercent:0,movePercent:20,stagedPrice:95,strike:100,premium:5,contractUnits:100}
const source={id:eventId,slug:'cpi-2026-10-20',kind:'cpi',title:'Synthetic CPI fixture',scheduled_at:scheduled,date_precision:'minute',provider:'BLS',source_url:'https://www.bls.gov/schedule/news_release/bls.ics',checked_at:'2026-10-19T07:30:00Z',provider_sequence:0,status:'scheduled'}
const event=storedDecisionEvent(source,now)
assert.ok(event);assert.equal(event.reviewAt,'2026-10-22T00:00:00.000Z')
assert.equal(eventReviewAt('2026-10-20T00:00:00Z'),'2026-10-21T00:00:00.000Z')
assert.equal(eventReviewAt('2026-03-08T03:30:00-04:00'),'2026-03-10T00:00:00.000Z')
for(const change of [{status:'cancelled'},{checked_at:'2026-10-18T23:59:59Z'},{checked_at:'2026-10-19T08:00:01Z'},{scheduled_at:now},{source_url:'https://example.com/fake'},{provider:'Unverified source'},{kind:'__proto__'},{date_precision:'second'},{provider_sequence:-1},{provider_sequence:.5},{slug:'../../auth'},{title:'bad\nname'}])assert.equal(storedDecisionEvent({...source,...change},now),null)
const draft={saveKey:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',name:'Decision before event',asset:'CUSTOM',inputs:input,eventId,eventRevision:eventRevision(event)}
assert.ok(parseScenarioDraft(draft,now))
for(const change of [{eventId:'not-an-id'},{eventRevision:null},{eventRevision:'forged'},{eventId:null},{event_reference:event}])assert.equal(parseScenarioDraft({...draft,...change},now),null)
assert.equal(decisionEvent({...event,precision:[event.precision]},now),null)
assert.equal(decisionEvent({...event,reviewAt:'2026-10-21T00:00:00Z'},now),null)
assert.equal(decisionReview({note:'Too early',created_at:'2026-10-21T23:59:59Z'},event),null)
assert.equal(decisionReview({note:' ',created_at:event.reviewAt},event),null)
assert.equal(reviewNote('a'.repeat(2001)),null);assert.equal(reviewNote('bad\u0001note'),null)
assert.equal(reviewNote('  A source note\nwith a second line.  '),'A source note\nwith a second line.')

// The fixture replaces the clock only inside this isolated PGlite instance.
// The migration is executed unchanged; no test clock or synthetic row reaches production.
const db=new PGlite(),rest=value=>JSON.parse(JSON.stringify(value))
await db.exec(`
create function gen_random_uuid() returns uuid language sql volatile as $$ select md5(random()::text||clock_timestamp()::text)::uuid $$;
set kaporal.fixture_now='2026-10-19T08:00:00Z';
create or replace function pg_catalog.now() returns timestamptz language sql stable as $$ select current_setting('kaporal.fixture_now')::timestamptz $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public,auth to anon,authenticated,service_role;
create table public.profiles(id uuid primary key);
insert into public.profiles values ('${owner}'),('${other}');
create table public.market_snapshots(id uuid primary key default gen_random_uuid(),symbol text,price numeric,provider text,captured_at timestamptz);
create table public.data_series(id uuid primary key default gen_random_uuid(),code text,is_public boolean);
create table public.data_points(id bigint generated always as identity,series_id uuid,value numeric,provider text,observed_at timestamptz);
create table public.economic_events(id uuid primary key,slug text,kind text,title text,scheduled_at timestamptz,date_precision text,provider text,source_url text,checked_at timestamptz,provider_sequence int,status text);
grant select on public.market_snapshots,public.data_series,public.data_points,public.economic_events to authenticated;
`)
await db.query('insert into public.economic_events values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',Object.values(source))
for(const ending of ['_private_decision_scenarios.sql','_event_linked_decision_reviews.sql']){
  const file=fs.readdirSync('supabase/migrations').find(name=>name.endsWith(ending))
  assert.ok(file);await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'))
}
async function role(id){await db.exec("reset role; set role authenticated; select set_config('request.jwt.claim.sub','"+id+"',false)")}
let counter=0
const key=()=> '00000000-0000-0000-0000-'+String(++counter).padStart(12,'0')
async function save({profile=owner,nonce=key(),id=eventId,revision=eventRevision(event)}={}){
  return rest((await db.query('insert into public.decision_scenarios(profile_id,save_key,name,asset,inputs,event_id,event_revision) values ($1,$2,$3,$4,$5,$6,$7) returning *',[profile,nonce,'Before event','CUSTOM',input,id,revision])).rows[0])
}
async function updateSource(column,value){await db.exec('reset role');await db.query('update public.economic_events set '+column+'=$1 where id=$2',[value,eventId]);await role(owner)}
async function review(id,note='I checked the official release and compared it with my original assumptions.',profile=owner){
  return rest((await db.query('insert into public.decision_scenario_reviews(scenario_id,profile_id,note) values ($1,$2,$3) returning *',[id,profile,note])).rows[0])
}
await db.exec('set role anon')
await assert.rejects(db.exec('select * from public.decision_scenario_reviews'),e=>e.code==='42501')
await assert.rejects(db.query('insert into public.decision_scenario_reviews(scenario_id,profile_id,note) values ($1,$2,$3)',[eventId,owner,'Forged']),e=>e.code==='42501')
await role(owner)
const nonce=key(),first=await save({nonce}),dto=savedScenario(first)
assert.ok(dto);assert.equal(dto.event.id,eventId);assert.equal(Date.parse(dto.event.reviewAt),Date.parse(event.reviewAt));assert.equal(dto.review,null)
assert.deepEqual(first.event_reference,JSON.parse(JSON.stringify({...event,scheduledAt:first.event_reference.scheduledAt,checkedAt:first.event_reference.checkedAt,reviewAt:first.event_reference.reviewAt})))
await assert.rejects(save({profile:other}),/scenario_owner_required/)
await assert.rejects(save({revision:null}),/event_unavailable/)
await assert.rejects(save({revision:'0:minute:0'}),/event_unavailable/)
await assert.rejects(db.query('insert into public.decision_scenarios(profile_id,save_key,name,asset,inputs,event_id,event_revision,event_reference) values ($1,$2,$3,$4,$5,$6,$7,$8)',[owner,key(),'Forged','CUSTOM',input,eventId,eventRevision(event),event]),e=>e.code==='42501')
await assert.rejects(db.query("update public.decision_scenarios set event_id=null where id=$1",[first.id]),e=>e.code==='42501')
for(const [column,bad,original] of [['status','cancelled','scheduled'],['checked_at','2026-10-18T00:00:00Z',source.checked_at],['checked_at','2026-10-19T09:00:00Z',source.checked_at],['source_url','https://example.com/fake',source.source_url],['scheduled_at','2026-10-21T12:30:00Z',scheduled],['provider_sequence',1,0],['date_precision','date','minute']]){
  await updateSource(column,bad);await assert.rejects(save(),/event_unavailable/);await updateSource(column,original)
}
await updateSource('status','cancelled')
await assert.rejects(save({nonce}),e=>e.code==='23505')
const preserved=rest((await db.query('select * from public.decision_scenarios where id=$1',[first.id])).rows[0])
assert.deepEqual(preserved,first)
await updateSource('status','scheduled')
// Epoch-based reminder/revision rules must survive session timezone and midnight boundaries.
for(const [zone,at,precision] of [['UTC','2026-10-20T00:00:00Z','minute'],['America/New_York','2026-11-01T01:30:00-04:00','date'],['Asia/Tokyo',scheduled,'minute'],['UTC','2026-10-20T12:30:00.1239Z','minute']]){
  await db.exec('reset role');await db.query("select set_config('TimeZone',$1,false)",[zone])
  await db.query('update public.economic_events set scheduled_at=$1,date_precision=$2 where id=$3',[at,precision,eventId]);await role(owner)
  const revised={...event,scheduledAt:at,precision}
  const boundary=await save({revision:eventRevision(revised)})
  assert.equal(Date.parse(boundary.event_reference.reviewAt),Date.parse(eventReviewAt(at)))
  assert.ok(Date.parse(boundary.event_reference.reviewAt)-Date.parse(at)>=86400000)
}
await db.exec('reset role');await db.query('update public.economic_events set scheduled_at=$1,date_precision=$2 where id=$3',[scheduled,'minute',eventId]);await role(owner)
const plain=await save({id:null,revision:null})
assert.equal(savedScenario(plain).event,null)
await assert.rejects(review(plain.id),/review_plan_required/)
await assert.rejects(review(first.id),/review_not_due/)
await db.exec("set kaporal.fixture_now='2026-10-21T23:59:59.999Z'")
await assert.rejects(review(first.id),/review_not_due/)
await role(other)
assert.equal((await db.query('select count(*)::int n from public.decision_scenarios')).rows[0].n,0)
await assert.rejects(review(first.id,'Someone else',other),/review_plan_required/)
await assert.rejects(review(first.id,'Forged owner',owner),/scenario_owner_required/)
await role(owner);await db.exec("set kaporal.fixture_now='2026-10-22T00:00:00Z'")
await assert.rejects(review(first.id,' \t\n '),e=>e.code==='23514')
await assert.rejects(review(first.id,'a'.repeat(2001)),e=>e.code==='23514')
await assert.rejects(review(first.id,'bad\u0001note'),e=>e.code==='23514')
await assert.rejects(db.query('insert into public.decision_scenario_reviews(scenario_id,profile_id,note,created_at) values ($1,$2,$3,$4)',[first.id,owner,'Backdated','2000-01-01']),e=>e.code==='42501')
const written=await review(first.id,'I read the source.\nMy entered price was an assumption, not a trade fill.')
assert.equal(Date.parse(written.created_at),Date.parse(event.reviewAt))
const complete=savedScenario({...first,review:written});assert.ok(complete.review)
assert.equal(complete.review.note,written.note)
assert.equal(savedScenario({...first,review:[written,written]}),null)
assert.equal(savedScenario({...plain,review:written}),null)
assert.equal(savedScenario({...first,event_reference:{...first.event_reference,sourceUrl:'javascript:alert(1)'}}),null)
assert.equal(savedScenario({...first,review:{...written,created_at:'2026-10-21T23:59:59Z'}}),null)
await assert.rejects(review(first.id),e=>e.code==='23505')
await assert.rejects(db.query("update public.decision_scenario_reviews set note='Rewritten' where scenario_id=$1",[first.id]),e=>e.code==='42501')
await assert.rejects(db.query('delete from public.decision_scenario_reviews where scenario_id=$1',[first.id]),e=>e.code==='42501')
await role(other)
assert.equal((await db.query('select count(*)::int n from public.decision_scenario_reviews')).rows[0].n,0)
assert.equal((await db.query('delete from public.decision_scenarios where id=$1 returning id',[first.id])).rows.length,0)
await role(owner)
assert.equal((await db.query('delete from public.decision_scenarios where id=$1 returning id',[first.id])).rows.length,1)
assert.equal((await db.query('select count(*)::int n from public.decision_scenario_reviews')).rows[0].n,0)
await db.exec('reset role; set role service_role')
await assert.rejects(db.exec('select * from public.decision_scenario_reviews'),e=>e.code==='42501')
await db.exec('reset role')
assert.equal((await db.query("select relrowsecurity from pg_class where oid='public.decision_scenario_reviews'::regclass")).rows[0].relrowsecurity,true)
for(const name of ['pin_decision_scenario_event','pin_decision_scenario_review'])assert.equal((await db.query("select prosecdef from pg_proc where oid=$1::regprocedure",['public.'+name+'()'])).rows[0].prosecdef,false)
await db.close()
console.log('Event decision QA passed: fresh official schedules, revision race rejection, frozen context, owner-only RLS, exact review-time boundary, immutable notes, legacy cases, replay and cascade deletion. Isolated fixtures only.')
