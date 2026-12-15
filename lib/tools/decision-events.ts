import { calendarSources, type EventKind } from '../events/calendar.ts'

export type DecisionEvent = {
  id: string; slug: string; kind: EventKind; title: string; scheduledAt: string;
  precision: 'minute' | 'date'; provider: string; sourceUrl: string;
  checkedAt: string; sequence: number; reviewAt: string;
}
export type DecisionReview = { note: string; createdAt: string }
export const eventRevision = (event: DecisionEvent): string => [Date.parse(event.scheduledAt), event.precision, event.sequence].join(':')
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const time = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) && Number.isFinite(Date.parse(v))
const official = {
  cpi: ['BLS', calendarSources.bls], ppi: ['BLS', calendarSources.bls], payrolls: ['BLS', calendarSources.bls],
  pce: ['BEA', calendarSources.bea], gdp: ['BEA', calendarSources.bea], fomc: ['Federal Reserve', calendarSources.fed],
} as const

// First UTC midnight at least 24 hours after the saved calendar timestamp.
// This is a journal reminder, not an execution time or an option expiry.
export function eventReviewAt(scheduledAt: string): string {
  const t = Date.parse(scheduledAt)
  return new Date(Math.ceil((t + 86400000) / 86400000) * 86400000).toISOString()
}

export function decisionEvent(v: unknown, savedAt: string): DecisionEvent | null {
  if (!object(v) || !time(savedAt) || typeof v.id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v.id)) return null
  if (typeof v.kind !== 'string' || !Object.hasOwn(official, v.kind)) return null
  const kind = v.kind as EventKind, [provider, sourceUrl] = official[kind]
  if (typeof v.slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,119}$/.test(v.slug) || !v.slug.startsWith(kind + '-')) return null
  if (typeof v.title !== 'string' || !v.title.trim() || v.title.length > 240 || /[\u0000-\u001f\u007f]/.test(v.title)) return null
  if (!time(v.scheduledAt) || !time(v.checkedAt) || !time(v.reviewAt) || (v.precision !== 'minute' && v.precision !== 'date')) return null
  if (v.provider !== provider || v.sourceUrl !== sourceUrl || !Number.isInteger(v.sequence) || Number(v.sequence) < 0 || Number(v.sequence) > 2147483647) return null
  if (Date.parse(savedAt) >= Date.parse(v.scheduledAt) || Date.parse(v.checkedAt) > Date.parse(savedAt) || Date.parse(savedAt) - Date.parse(v.checkedAt) > 8 * 3600000 || Date.parse(v.reviewAt) !== Date.parse(eventReviewAt(v.scheduledAt))) return null
  return { id: v.id, slug: v.slug, kind, title: v.title, scheduledAt: v.scheduledAt, precision: v.precision as 'minute' | 'date', provider, sourceUrl, checkedAt: v.checkedAt, sequence: Number(v.sequence), reviewAt: v.reviewAt }
}

export function storedDecisionEvent(row: unknown, now = new Date().toISOString()): DecisionEvent | null {
  if (!object(row) || row.status !== 'scheduled' || !time(row.scheduled_at)) return null
  return decisionEvent({ id: row.id, slug: row.slug, kind: row.kind, title: row.title, scheduledAt: row.scheduled_at,
    precision: row.date_precision, provider: row.provider, sourceUrl: row.source_url, checkedAt: row.checked_at,
    sequence: row.provider_sequence, reviewAt: eventReviewAt(row.scheduled_at) }, now)
}

export const reviewNote = (v: unknown): string | null => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 2000 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v) ? v.trim() : null
export function decisionReview(v: unknown, event: DecisionEvent | null): DecisionReview | null {
  if (Array.isArray(v)) { if (v.length !== 1) return null; v = v[0] }
  if (!event || !object(v) || !time(v.created_at)) return null
  const note = reviewNote(v.note)
  return note && Date.parse(v.created_at) >= Date.parse(event.reviewAt) ? { note, createdAt: v.created_at } : null
}
