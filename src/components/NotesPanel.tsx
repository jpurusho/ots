import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth-context'
import { logActivity } from '@/lib/activity'
import { collectNotes, noteKey, savedNote, type NotedOffering, type NoteKind, type NoteOptions } from '@/lib/report-notes'

interface Props {
  offerings: NotedOffering[]
  options: NoteOptions
  onChange: (options: NoteOptions) => void
  /** Extra note covering the whole period; omitted for single cards */
  periodNote?: string
  onPeriodNoteChange?: (value: string) => void
  formatDate: (d: string | null) => string
}

export default function NotesPanel({ offerings, options, onChange, periodNote, onPeriodNoteChange, formatDate }: Props) {
  const queryClient = useQueryClient()
  const { appUser } = useAuth()
  const [savingId, setSavingId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [showDates, setShowDates] = useState(false)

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
          <label className="text-xs text-muted">
            {formatDate(o.offering_date)} — {kind === 'ai' ? 'AI note (edits apply to this send only)' : 'Additional note'}
          </label>
          {kind === 'additional' && value !== saved && (
            <button onClick={() => save(o.id, value)} disabled={savingId === o.id}
              className="text-xs text-primary hover:underline cursor-pointer disabled:opacity-50">
              {savingId === o.id ? 'Saving...' : 'Save to offering'}
            </button>
          )}
        </div>
        <textarea value={value} onChange={e => setEdit(key, e.target.value)} rows={2}
          className="w-full px-3 py-1.5 text-sm rounded-lg border border-border bg-background" />
      </div>
    )
  }

  const checkbox = (label: string, checked: boolean, set: (v: boolean) => void) => (
    <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
      <input type="checkbox" checked={checked} onChange={e => set(e.target.checked)}
        className="w-3.5 h-3.5 rounded border-border cursor-pointer" />
      <span>{label}</span>
    </label>
  )

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-4 flex-wrap">
        {checkbox('Include AI notes', options.includeAi, v => onChange({ ...options, includeAi: v }))}
        {checkbox('Include additional notes', options.includeAdditional, v => onChange({ ...options, includeAdditional: v }))}
      </div>
      {(options.includeAi || options.includeAdditional) && (
        <p className="text-xs text-muted">{'Start a line with "- " for a bullet. Type ^1 for a superscript. <b>, <i> and <u> also work.'}</p>
      )}
      {(options.includeAi || options.includeAdditional) && (
        <div className="max-h-72 overflow-y-auto space-y-2 rounded-lg border border-border p-3">
          {options.includeAdditional && onPeriodNoteChange && (
            <div className="space-y-1">
              <label className="text-xs text-muted">Note for the whole report or summary (not saved)</label>
              <textarea value={periodNote} onChange={e => onPeriodNoteChange(e.target.value)} rows={2}
                className="w-full px-3 py-1.5 text-sm rounded-lg border border-border bg-background" />
            </div>
          )}
          {options.includeAi && !offerings.some(o => savedNote(o, 'ai')) && (
            <p className="text-xs text-warning">No AI note is saved for {offerings.length === 1 ? 'this offering' : 'these offerings'}, so none will be included.</p>
          )}
          {collapsible && (
            <button onClick={() => setShowDates(!showDates)} aria-expanded={showDates}
              className="flex items-center gap-1 text-xs text-primary hover:underline cursor-pointer">
              {showDates ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              {showDates ? 'Hide' : 'Show'} notes by date ({notedCount} of {offerings.length} will be included)
            </button>
          )}
          {(!collapsible || showDates) && offerings.map(o => [
            options.includeAdditional && field(o, 'additional'),
            options.includeAi && savedNote(o, 'ai') && field(o, 'ai'),
          ])}
        </div>
      )}
      {error && <p className="text-xs text-destructive">Could not save note: {error}</p>}
    </div>
  )
}
