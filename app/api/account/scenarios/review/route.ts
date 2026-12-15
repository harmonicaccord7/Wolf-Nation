import { createClient } from '../../../../../lib/supabase/server'
import { reply } from '../../../../../lib/studio-access'
import { scenarioColumns } from '../../../../../lib/data/decision-scenarios'
import { savedScenario, scenarioId } from '../../../../../lib/tools/decision-scenarios'
import { reviewNote, decisionReview } from '../../../../../lib/tools/decision-events'
export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function POST(request: Request) {
  const db = await createClient(), { data: { user } } = await db.auth.getUser()
  if (!user) return reply({ error: 'Authentication required' }, 401)
  if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) return reply({ error: 'Use this website to review a scenario.' }, 403)
  if (Number(request.headers.get('content-length')) > 8192) return reply({ error: 'Review is too long.' }, 400)
  const text = await request.text().catch(() => '')
  let value: unknown
  try { value = text.length <= 8192 ? JSON.parse(text) : null } catch { value = null }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return reply({ error: 'Provide the scenario and your review note.' }, 400)
  const v = value as Record<string, unknown>, note = reviewNote(v.note)
  if (Object.keys(v).length !== 2 || !scenarioId(v.scenarioId) || !note) return reply({ error: 'Provide the scenario and a review of 1 to 2,000 characters.' }, 400)
  const source = await db.from('decision_scenarios').select(scenarioColumns).eq('id', v.scenarioId).eq('profile_id', user.id).maybeSingle()
  if (source.error) return reply({ error: 'Saved scenarios are temporarily unavailable.' }, 503)
  const plan = savedScenario(source.data)
  if (!plan) return reply({ error: 'Saved scenario not available.' }, 404)
  if (!plan.event) return reply({ error: 'This scenario has no saved event context.' }, 409)
  if (plan.review) return plan.review.note === note ? reply({ review: plan.review }) : reply({ error: 'This review is already saved and cannot be overwritten.' }, 409)
  const inserted = await db.from('decision_scenario_reviews').insert({ scenario_id: plan.id, profile_id: user.id, note }).select('note,created_at').single()
  if (inserted.error?.code === '23505') {
    const existing = await db.from('decision_scenario_reviews').select('note,created_at').eq('scenario_id', plan.id).eq('profile_id', user.id).maybeSingle()
    const parsed = decisionReview(existing.data, plan.event)
    return parsed?.note === note ? reply({ review: parsed }) : reply({ error: 'This review is already saved and cannot be overwritten.' }, 409)
  }
  if (inserted.error?.message?.includes('review_not_due')) return reply({ error: 'The fixed review time has not arrived. Your saved assumptions are unchanged.' }, 409)
  const parsed = decisionReview(inserted.data, plan.event)
  return inserted.error || !parsed ? reply({ error: 'The review could not be saved.' }, 503) : reply({ review: parsed }, 201)
}
