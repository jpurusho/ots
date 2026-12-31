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

export const noteKey = (id: number, kind: NoteKind) => `${id}:${kind}`

export function savedNote(o: NotedOffering, kind: NoteKind): string {
  if (kind === 'additional') return o.report_notes || ''
  // Review shows both fields as "AI Notes": the scan's comments and the editable `notes`
  let scanNote = ''
  try {
    const data = typeof o.scan_data === 'string' ? JSON.parse(o.scan_data) : o.scan_data
    scanNote = (data as { notes?: string } | null)?.notes?.trim() || ''
  } catch { /* unreadable scan data: fall through to `notes` */ }
  const edited = o.notes?.trim() || ''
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

/**
 * Lines to print: AI notes under a "Notes" heading, then additional notes exactly as typed.
 * With formatDate, each note is prefixed by its offering date.
 */
export function noteLines(notes: Note[], formatDate?: (d: string | null) => string, periodNote = ''): string[] {
  const line = ({ date, text }: Note) => {
    if (!formatDate) return text
    const separator = text.includes('\n') || text.startsWith('- ') ? '\n' : ' — '
    return formatDate(date) + separator + text
  }
  const ai = notes.filter(n => n.kind === 'ai').map(line)
  return [
    ...(ai.length > 0 ? ['<b>Notes</b>', ...ai] : []),
    ...(periodNote.trim() ? [periodNote.trim()] : []),
    ...notes.filter(n => n.kind === 'additional').map(line),
  ]
}

/** Email-safe notes block. Lines are plain text and are escaped here. */
export function notesHtml(lines: string[]): string {
  if (lines.length === 0) return ''
  return '<div style="font-size:11px;color:#475569;line-height:1.5">' +
    lines.map(l => '<div style="margin-bottom:4px">' + formatNoteHtml(l) + '</div>').join('') +
    '</div>'
}
