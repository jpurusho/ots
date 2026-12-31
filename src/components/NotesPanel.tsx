import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth-context'
import { logActivity } from '@/lib/activity'
import { collectNotes, noteKey, savedNote, type NotedOffering, type NoteKind, type NoteOptions } from '@/lib/report-notes'

export interface AnnotationField {
  key: string
  label: string
  value: string
}

interface Props {
  offerings: NotedOffering[]
  options: NoteOptions
  onChange: (options: NoteOptions) => void
  /** Note covering the whole period; omitted for single cards */
  periodNote?: AnnotationField
  /** Reasons for missing Sundays; omitted for cards */
  missing?: AnnotationField[]
  onAnnotationChange: (key: string, value: string) => void
  onAnnotationSave: (key: string) => void
  annotationError: string
  formatDate: (d: string | null) => string
}

const textareaClass = 'w-full px-3 py-1.5 text-sm rounded-lg border border-border bg-background'

const KIND_LABELS: Record<NoteKind, string> = {
  slip: 'Note from slip (edits apply to this send only)',
  ai: 'AI note (edits apply to this send only)',
  additional: 'Additional note',
}

export default function NotesPanel({
  offerings, options, onChange, periodNote, missing,
  onAnnotationChange, onAnnotationSave, annotationError, formatDate,
}: Props) {
  const queryClient = useQueryClient()
  const { appUser } = useAuth()
  const [savingId, setSavingId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [showDates, setShowDates] = useState(false)
  const [showMissing, setShowMissing] = useState(false)

  const anyNotes = options.includeSlip || options.includeAi || options.includeAdditional
  const includeMissing = options.includeMissing && !!missing
  // Collapsed notes are still sent, so the toggle says how many there are
  const collapsible = offerings.length > 1
  const notedCount = new Set(collectNotes(offerings, options).map(n => n.offeringId)).size

  const setEdit = (key: string, value: string) =>
    onChange({ ...options, edits: { ...options.edits, [key]: value } })

  const save = async (id: number, value: string) => {
    setSavingId(id)
    setError('')
    const { error } = await supabase
      .from('offerings')
      .update({ report_notes: value.trim() || null, modified_at: new Date().toISOString() })
      .eq('id', id)
    if (error) setError(error.message)
    else {
      logActivity(appUser?.email || null, 'update_note', `Updated additional note on offering #${id}`, 'offering', id)
      await queryClient.invalidateQueries({ queryKey: ['offerings'] })
      const edits = { ...options.edits }
      delete edits[noteKey(id, 'additional')]
      onChange({ ...options, edits })
    }
    setSavingId(null)
  }

  const field = (o: NotedOffering, kind: NoteKind) => {
    const key = noteKey(o.id, kind)
    const saved = savedNote(o, kind)
    const value = options.edits[key] ?? saved
    return (
      <div key={key} className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs text-muted">{formatDate(o.offering_date)} — {KIND_LABELS[kind]}</label>
          {kind === 'additional' && value !== saved && (
            <button onClick={() => save(o.id, value)} disabled={savingId === o.id}
              className="text-xs text-primary hover:underline cursor-pointer disabled:opacity-50">
              {savingId === o.id ? 'Saving...' : 'Save to offering'}
            </button>
          )}
        </div>
        <textarea value={value} onChange={e => setEdit(key, e.target.value)} rows={2} className={textareaClass} />
      </div>
    )
  }

  const annotation = (f: AnnotationField, label: string) => (
    <div key={f.key} className="space-y-1">
      <label className="text-xs text-muted">{label}</label>
      <textarea value={f.value} rows={2} className={textareaClass}
        onChange={e => onAnnotationChange(f.key, e.target.value)}
        onBlur={() => onAnnotationSave(f.key)} />
    </div>
  )

  const toggle = (open: boolean, set: (v: boolean) => void, text: string) => (
    <button onClick={() => set(!open)} aria-expanded={open}
      className="flex items-center gap-1 text-xs text-primary hover:underline cursor-pointer">
      {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
      {open ? 'Hide' : 'Show'} {text}
    </button>
  )

  const checkbox = (label: string, option: Exclude<keyof NoteOptions, 'edits'>) => (
    <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
      <input type="checkbox" checked={options[option]} onChange={e => onChange({ ...options, [option]: e.target.checked })}
        className="w-3.5 h-3.5 rounded border-border cursor-pointer" />
      <span>{label}</span>
    </label>
  )

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-4 flex-wrap">
        {checkbox('Include amount breakdown', 'includeBreakdown')}
        {checkbox('Include notes from slip', 'includeSlip')}
        {checkbox('Include AI notes', 'includeAi')}
        {checkbox('Include additional notes', 'includeAdditional')}
        {missing && checkbox('Include missing Sundays', 'includeMissing')}
      </div>
      {(anyNotes || includeMissing) && (
        <>
          <p className="text-xs text-muted">{'Start a line with "- " for a bullet. Type ^1 for a superscript. <b>, <i> and <u> also work.'}</p>
          <div className="max-h-72 overflow-y-auto space-y-2 rounded-lg border border-border p-3">
            {options.includeAdditional && periodNote &&
              annotation(periodNote, 'Note for the whole report or summary (saved for this period)')}
            {options.includeSlip && !offerings.some(o => savedNote(o, 'slip')) && (
              <p className="text-xs text-warning">No note from the slip is saved here. Only slips scanned or rescanned from now on keep these separately.</p>
            )}
            {options.includeAi && !offerings.some(o => savedNote(o, 'ai')) && (
              <p className="text-xs text-warning">No AI note is saved for {offerings.length === 1 ? 'this offering' : 'these offerings'}, so none will be included.</p>
            )}
            {anyNotes && collapsible &&
              toggle(showDates, setShowDates, `notes by date (${notedCount} of ${offerings.length} have notes to include)`)}
            {anyNotes && (!collapsible || showDates) && offerings.map(o => [
              options.includeAdditional && field(o, 'additional'),
              options.includeSlip && savedNote(o, 'slip') && field(o, 'slip'),
              options.includeAi && savedNote(o, 'ai') && field(o, 'ai'),
            ])}
            {includeMissing && missing.length === 0 && (
              <p className="text-xs text-muted">No Sundays are missing in this period.</p>
            )}
            {includeMissing && missing.length > 0 && toggle(showMissing, setShowMissing,
              `missing Sundays (${missing.length}, ${missing.filter(m => m.value.trim()).length} with a reason)`)}
            {includeMissing && showMissing && missing.map(m => annotation(m, `${m.label} — reason (saved automatically)`))}
          </div>
        </>
      )}
      {(error || annotationError) && <p className="text-xs text-destructive">Could not load or save notes: {error || annotationError}</p>}
    </div>
  )
}
