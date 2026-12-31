// Optional AI notes and user-written notes for emails and PDF reports.

export interface NotedOffering {
  id: number
  offering_date: string | null
  scan_data: unknown
  notes: string | null
  report_notes: string | null
}

export type NoteKind = 'ai' | 'additional'

export interface NoteOptions {
  includeAi: boolean
  includeAdditional: boolean
  /** Unsaved edits made before sending, keyed by noteKey() */
  edits: Record<string, string>
}

export interface Note {
  offeringId: number
  date: string | null
  kind: NoteKind
  text: string
}

export const NOTE_LABELS: Record<NoteKind, string> = {
  ai: 'AI note',
  additional: 'Note',
}

export const noteKey = (id: number, kind: NoteKind) => `${id}:${kind}`

// Scanning writes this totals line into `notes`; the card already shows the totals
const TOTALS_LINE = /^(General|Cash|Sunday School|Building Fund|Misc|Total): \$[\d.,]+( \| [A-Za-z ]+: \$[\d.,]+)*$/

export function savedNote(o: NotedOffering, kind: NoteKind): string {
  if (kind === 'additional') return o.report_notes || ''
  // Review shows both fields as "AI Notes": the scan's comments and the editable `notes`
  let scanNote = ''
  try {
    const data = typeof o.scan_data === 'string' ? JSON.parse(o.scan_data) : o.scan_data
    scanNote = (data as { notes?: string } | null)?.notes?.trim() || ''
  } catch { /* unreadable scan data: fall through to `notes` */ }
  const edited = (o.notes || '').split('\n').filter(l => !TOTALS_LINE.test(l.trim())).join('\n').trim()
  return [...new Set([scanNote, edited])].filter(Boolean).join('\n')
}

/** Combined same-date rows carry their original offerings in _groupedOfferings. */
export function expandGroups<T extends NotedOffering>(offerings: T[]): T[] {
  return offerings.flatMap(o => (o as T & { _groupedOfferings?: T[] })._groupedOfferings || [o])
}

export function collectNotes(offerings: NotedOffering[], opts: NoteOptions): Note[] {
  const kinds: NoteKind[] = []
  if (opts.includeAdditional) kinds.push('additional')
  if (opts.includeAi) kinds.push('ai')

  return expandGroups(offerings).flatMap(o => kinds.flatMap(kind => {
    const text = (opts.edits[noteKey(o.id, kind)] ?? savedNote(o, kind)).trim()
    return text ? [{ offeringId: o.id, date: o.offering_date, kind, text }] : []
  }))
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Escapes a note, then applies "- " bullets, ^1 superscripts and line breaks. */
export const formatNoteHtml = (note: string) =>
  escapeHtml(note)
    .replace(/^[ \t]*- /gm, '• ')
    .replace(/\^(\d+)/g, '<sup>$1</sup>')
    .replace(/\n/g, '<br>')

/** Prefixes a note with its label, keeping a list's first bullet on its own line. */
export const labelNote = (label: string, text: string) =>
  `${label}:${text.includes('\n') || text.startsWith('- ') ? '\n' : ' '}${text}`

/** Email-safe notes block. Lines are plain text and are escaped here. */
export function notesHtml(lines: string[]): string {
  if (lines.length === 0) return ''
  return '<div style="font-size:11px;color:#475569;line-height:1.5">' +
    '<div style="font-weight:700;margin-bottom:4px">Notes</div>' +
    lines.map(l => '<div style="margin-bottom:4px">' + formatNoteHtml(l) + '</div>').join('') +
    '</div>'
}
