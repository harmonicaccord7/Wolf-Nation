import { createClient } from '../supabase/server'
import { storedDecisionEvent } from '../tools/decision-events'

export async function getDecisionEvent(slug: string) {
  if (typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,119}$/.test(slug)) return null
  try {
    const db = await createClient()
    const { data, error } = await db.from('economic_events').select('id,slug,kind,title,scheduled_at,date_precision,provider,source_url,checked_at,provider_sequence,status').eq('slug', slug).maybeSingle()
    return error ? null : storedDecisionEvent(data)
  } catch { return null }
}
