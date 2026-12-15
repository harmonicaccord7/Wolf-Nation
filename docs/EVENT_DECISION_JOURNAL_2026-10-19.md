# Event-linked decision journal — prepared October 19, 2026

Status: local candidate on `develop/event-linked-scenarios`, based on production main `dcbf171a516e457fca2c02c7c8b3874f07c8482b` (PR #48). No push, PR, GitHub CI, merge, production migration or deployment has occurred for this increment. The GitHub connection is still unavailable. Keep the separate October 16 research branch intact.

## User outcome

From a stored upcoming event, a reader can open Decision Lab, enter assumptions and deliberately save a private plan. The saved case preserves the official calendar's provider, source URL, check time, schedule, precision and sequence alongside the existing immutable calculation/reference. A fixed review reminder is the first UTC midnight at least 24 hours after the saved calendar timestamp. A date-only calendar remains date-only; the reminder is neither an announcement time nor an option expiry.

After that time, the owner may save one private review note of up to 2,000 characters. The recording time is fixed by the database. Repeated identical requests are idempotent; a conflicting note cannot overwrite the first. Deleting the parent scenario deliberately deletes its review. Notes remain clearly labelled as personal observations, not verified prices, executed trades, model scores or public financial reporting.

This is a free first step in the proposed event → assumptions → review workflow. It does not establish demand, premium value, model skill or guaranteed profit. Automatic source-pinned market-outcome calculations, immutable decision exports, useful exposure filters and a repeated-use pilot remain separate future increments. Existing free calculators and archives remain free.

## Integrity and access

- Only a stored, scheduled future event checked within eight hours can be attached. Kind/provider/source URL combinations must match the existing official BLS, BEA or Federal Reserve calendars. Client-supplied source snapshots are never accepted.
- A schedule-time/precision/sequence token is checked inside the insert trigger. A reschedule between loading and saving rejects the new plan rather than silently changing its date. Retries of an existing completed save preserve its original context even after the source changes.
- The existing source-reference pinning, 50-case quota and owner lock remain intact. The new event trigger runs after the existing pin trigger; all functions are security invoker with an empty search path.
- Reviews use RLS and explicit column grants. Anonymous access, another owner's record, client-supplied creation times, direct edits and standalone deletion are denied. No staff exception, service-role shortcut or editable JWT metadata is added.
- API handlers check the genuine Auth user, same origin, bounded bodies and owner predicates. Responses are no-store. A missing migration or corrupt stored context fails closed. The ordinary manual calculator still opens when an event cannot be verified.
- The review note is React text, including source URLs typed as text. It is not interpreted as HTML or broadcast to anyone. No editorial, newsletter, credentials, payment or prediction controls change.

## Local evidence

- `qa:tools`: arithmetic, Africa, original saved-scenario and new event/RLS fixtures passed. The new handler/render fixture also passed separately after being added to the script chain. Billing sandbox safeguards remain intact.
- The actual migration executed unchanged in isolated PGlite with a fixture-only clock. Tests cover owner isolation, source freshness/forgery, schedule revisions, snapshot preservation/replay, premature reviews, the exact due-time boundary, duplicate/conflict/overwrite rejection and deletion cascade. UTC, New York DST, Tokyo and fractional timestamp boundaries reproduce the same reminder/revision rules.
- Actual review handlers and server rendering run with isolated data stubs: authentication/origin/body rejection, owner filters, idempotent/conflicting responses, missing/corrupt records, due-time errors, no-store and escaped note text pass. These are synthetic tests, not an authenticated owner session.
- Typecheck and the ordinary production build passed with dummy public configuration; 51 static pages generated. The initial build failed because a temporary dependency symlink escaped Turbopack's root; replacing the symlink with a normal local dependency directory fixed it without changing build settings.
- Launch route/link QA passed: 28 public routes, 10 listed private/transactional routes, 176 static internal links.
- A locally built server returned 401 with `Authentication required` and a Cache-Control directive containing `no-store` for scenario GET/POST/DELETE and review POST, without a user session. Framework-added private/no-cache directives are retained.
- Twelve scenario browser test entries compile/register across the three configured device projects. The new case covers frozen event context, a failed past-event copy retaining inputs, review/reload, literal script text, removal from the working copy and landscape overflow. These cases were **not run**: the pinned browser download returned an invalid/truncated archive. Do not weaken assertions, change the browser version or claim a device pass.

## Production/access observations

Read-only October 19 checks: main remains PR #48; CI `38696116050` is successful and GitHub's intended Vercel status links to successful production `DTJVCvm87cF7QY9ppLoT7Dz9Hwnc`. At 20:04 UTC, the database has 44 draft newsletter issues and zero published. At 20:16 UTC, 46 future scheduled events across BLS, BEA and the Fed have checks within eight hours. This is source availability, not editorial approval or a model result.

The connected browser timed out before inspection; its sign-in state is unknown. Genuine editor publication/consented issue delivery and real reader save/reopen/review acceptance remain unperformed. Native leaked-password protection is still disabled on the observed Free organization; Supabase's current official documentation requires Pro or above. No purchase or credential change is authorized. The billing provider test-mode connection remains a separate prerequisite for genuine checkout acceptance.

## Release sequence

1. Restore the authorized GitHub connection for `harmonicaccord7/Wolf-Nation`, fetch main, reconcile changes and open a focused PR. Keep the model-research package separate.
2. Run the complete unchanged CI suite on the exact candidate, including real desktop/phone browsers. Fix any failures; synthetic fixtures do not close owner acceptance.
3. After reviewing the additive migration, apply `20261019200648_event_linked_decision_reviews.sql` through the authorized Supabase migration workflow before deploying code that selects its columns. Check migration history, RLS/grants/advisors and existing-scenario reads. Do not apply an edited migration over an already-recorded version.
4. Check the intended Vercel preview and signed-out boundaries. When the owner's genuine session is available, verify event → save/reopen, ownership, the premature-review rejection and deletion. Record a real due-review/reload only when an actual voluntary plan matures; never backdate a production plan or call a fixture an owner acceptance. No synthetic records may remain in production. That future personal-review observation does not hold unrelated checked application increments.
5. Merge only the fully checked commit when green, then verify main CI, the intended production deployment and public health. Record exact IDs and any still-unobserved authenticated flow in issue #22 and the repository handoff; do not mark the newsletter or genuine reader gates complete based on these tests.

Current sources: https://supabase.com/docs/guides/database/postgres/row-level-security and https://supabase.com/docs/guides/auth/password-security. The October 19 changelog check found no change to the SQL/RLS conventions used here; relevant PostgreSQL and TLS notices were read. This work introduces no legacy encryption, custom operators or TLS configuration.
