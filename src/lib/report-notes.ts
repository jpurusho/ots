// Optional amount breakdown, slip notes, AI notes and user-written notes for emails and PDF reports.

export interface NotedOffering {
  id: number
  offering_date: string | null
  scan_data: unknown
  notes: string | null
  report_notes: string | null
  general: number
  cash: number
  sunday_school: number
  building_fund: number
  misc: number
}

export type Category = 'general' | 'cash' | 'sunday_school' | 'building_fund' | 'misc'
export type NoteKind = 'slip' | 'ai' | 'additional'

export interface NoteOptions {
  includeBreakdown: boolean
  includeSlip: boolean
  includeAi: boolean
  includeAdditional: boolean
  includeMissing: boolean
  /** Unsaved edits made before sending, keyed by noteKey() */
  edits: Record<string, string>
}

export interface Note {
  offeringId: number
  date: string | null
  kind: NoteKind
  text: string
}

export const DEFAULT_NOTE_OPTIONS: NoteOptions = {
  includeBreakdown: false, includeSlip: false, includeAi: false,
  includeAdditional: false, includeMissing: false, edits: {},
}

export const noteKey = (id: number, kind: NoteKind) => `${id}:${kind}`

interface ScanData {
  notes?: string
  slip_notes?: string
  sections?: Record<string, { denominations?: Record<string, number> }>
}

function scanDataOf(o: NotedOffering): ScanData {
  try {
    let data: unknown = o.scan_data
    // Older rows can be double-encoded
    for (let i = 0; i < 2 && typeof data === 'string'; i++) data = JSON.parse(data)
    return (data as ScanData | null) || {}
  } catch {
    return {}
  }
}

// Scanning writes a totals line into `notes`. It goes stale when amounts are corrected,
// so it is dropped here; the amount breakdown is worked out from current figures instead.
const TOTALS_LINE = /^(General|Cash|Sunday School|Building Fund|Misc|Total): \$[\d.,]+( \| [A-Za-z ]+: \$[\d.,]+)*$/

const withoutTotals = (s: string) =>
  s.split('\n').filter(l => !TOTALS_LINE.test(l.trim())).join('\n').trim()

export function savedNote(o: NotedOffering, kind: NoteKind): string {
  if (kind === 'additional') return o.report_notes || ''
  const data = scanDataOf(o)
  if (kind === 'slip') return data.slip_notes?.trim() || ''
  // Review shows both the scan's remarks and the editable `notes` as "AI Notes"
  return [...new Set([withoutTotals(data.notes || ''), withoutTotals(o.notes || '')])].filter(Boolean).join('\n')
}

const CATEGORIES: { key: Category; label: string; section: string }[] = [
  { key: 'general', label: 'General', section: 'general_checks' },
  { key: 'cash', label: 'Cash', section: 'general_cash' },
  { key: 'sunday_school', label: 'Sunday School', section: 'sunday_school_cash' },
  { key: 'building_fund', label: 'Building Fund', section: 'building_fund_checks' },
  { key: 'misc', label: 'Misc', section: 'other_checks' },
]

/** Category totals and cash by bill, from the current figures. */
export function amountBreakdown(o: NotedOffering, categories: Category[]): string {
  const data = scanDataOf(o)
  const shown = CATEGORIES.filter(c => categories.includes(c.key) && o[c.key] > 0)
  if (shown.length === 0) return ''
  const total = shown.reduce((sum, c) => sum + o[c.key], 0)
  const lines = [
    [...shown.map(c => `${c.label}: $${o[c.key].toFixed(2)}`), `Total: $${total.toFixed(2)}`].join(' | '),
  ]
  for (const c of shown) {
    const bills = Object.entries(data.sections?.[c.section]?.denominations || {})
      .filter(([, count]) => Number(count) > 0)
      .sort(([a], [b]) => Number(b) - Number(a))
    // Leave the bills out if the amount was later overwritten and they no longer add up
    const sum = bills.reduce((s, [bill, count]) => s + Number(bill) * Number(count), 0)
    if (bills.length > 0 && Math.abs(sum - o[c.key]) < 0.005) {
      lines.push(`${c.label} bills: ${bills.map(([bill, count]) => `$${bill} × ${count}`).join(', ')}`)
    }
  }
  return lines.join('\n')
}

/** Combined same-date rows carry their original offerings in _groupedOfferings. */
export function expandGroups<T extends NotedOffering>(offerings: T[]): T[] {
  return offerings.flatMap(o => (o as T & { _groupedOfferings?: T[] })._groupedOfferings || [o])
}

export function collectNotes(offerings: NotedOffering[], opts: NoteOptions): Note[] {
  const kinds: NoteKind[] = []
  if (opts.includeSlip) kinds.push('slip')
  if (opts.includeAi) kinds.push('ai')
  if (opts.includeAdditional) kinds.push('additional')

  return expandGroups(offerings).flatMap(o => kinds.flatMap(kind => {
    const text = (opts.edits[noteKey(o.id, kind)] ?? savedNote(o, kind)).trim()
    return text ? [{ offeringId: o.id, date: o.offering_date, kind, text }] : []
  }))
}

/** Escapes a note, then restores basic tags and applies "- " bullets, ^1 superscripts and line breaks. */
export function formatNoteHtml(note: string): string {
  let out = escapeHtml(note)
    .replace(/&lt;br\s*\/?&gt;/gi, '\n')
    .replace(/^[ \t]*- /gm, '• ')
    .replace(/\^(\d+)/g, '<sup>$1</sup>')
  // Only matched pairs become tags; anything else stays visible as typed
  const pair = /&lt;(b|i|u|sup|sub|strong|em)&gt;([\s\S]*?)&lt;\/\1&gt;/gi
  for (let prev = ''; prev !== out;) {
    prev = out
    out = out.replace(pair, '<$1>$2</$1>')
  }
  return out.replace(/\n/g, '<br>')
}

export interface LineSettings {
  categories: Category[]
  /** Prefixes each entry with its offering date (reports and summaries) */
  formatDate?: (d: string | null) => string
  periodNote?: string
}

/**
 * Lines to print: the amount breakdown, then slip and AI notes under "Notes",
 * then the period note and additional notes exactly as typed.
 */
export function noteLines(offerings: NotedOffering[], opts: NoteOptions, settings: LineSettings): string[] {
  const { categories, formatDate, periodNote = '' } = settings
  const dated = (date: string | null, text: string) => {
    if (!formatDate) return text
    const separator = text.includes('\n') || text.startsWith('- ') ? '\n' : ' — '
    return formatDate(date) + separator + text
  }
  const amounts = !opts.includeBreakdown ? [] : expandGroups(offerings).flatMap(o => {
    const text = amountBreakdown(o, categories)
    return text ? [dated(o.offering_date, text)] : []
  })
  const notes = collectNotes(offerings, opts)
  const scanned = notes.filter(n => n.kind !== 'additional').map(n => dated(n.date, n.text))
  return [
    ...(amounts.length > 0 ? ['<b>Amount breakdown</b>', ...amounts] : []),
    ...(scanned.length > 0 ? ['<b>Notes</b>', ...scanned] : []),
    ...(opts.includeAdditional && periodNote.trim() ? [periodNote.trim()] : []),
    ...notes.filter(n => n.kind === 'additional').map(n => dated(n.date, n.text)),
  ]
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Email-safe notes block. Lines are plain text and are escaped here. */
export function notesHtml(lines: string[]): string {
  if (lines.length === 0) return ''
  return '<div style="font-size:11px;color:#475569;line-height:1.5">' +
    lines.map(l => '<div style="margin-bottom:4px">' + formatNoteHtml(l) + '</div>').join('') +
    '</div>'
}
