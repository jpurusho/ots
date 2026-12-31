// Saved report text: reasons for missing Sundays and a note per report period.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth-context'
import { logActivity } from '@/lib/activity'

export function useReportAnnotations() {
  const queryClient = useQueryClient()
  const { appUser } = useAuth()
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState('')

  const { data: saved, error: loadError } = useQuery({
    queryKey: ['report_annotations'],
    queryFn: async () => {
      const { data, error } = await supabase.from('report_annotations').select('key, note')
      if (error) throw error
      return Object.fromEntries((data as { key: string; note: string }[]).map(r => [r.key, r.note]))
    },
  })

  const value = (key: string) => drafts[key] ?? saved?.[key] ?? ''
  const setDraft = (key: string, text: string) => setDrafts(d => ({ ...d, [key]: text }))

  const save = async (key: string) => {
    const draft = drafts[key]
    if (draft === undefined || draft === (saved?.[key] ?? '')) return
    setSaveError('')
    const note = draft.trim()
    const { error } = note
      ? await supabase.from('report_annotations').upsert({ key, note, updated_at: new Date().toISOString() })
      : await supabase.from('report_annotations').delete().eq('key', key)
    if (error) {
      setSaveError(error.message)
      return
    }
    logActivity(appUser?.email || null, 'update_note', `Updated report note ${key}`)
    await queryClient.invalidateQueries({ queryKey: ['report_annotations'] })
    // Keep anything typed while the save was in flight
    setDrafts(d => {
      if (d[key] !== draft) return d
      const next = { ...d }
      delete next[key]
      return next
    })
  }

  return { value, setDraft, save, error: saveError || loadError?.message || '' }
}
