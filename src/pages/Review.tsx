import { fetchAllRows } from '@/lib/periods'
import { getBackendUrl } from '@/lib/backend'
import { useState, useRef, useCallback, useEffect, useMemo } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth-context'
import { logActivity } from '@/lib/activity'
import {
  CheckCircle, Loader2, ChevronLeft, ChevronRight,
  Eye, Pencil, Save, RotateCcw, Trash2, FileText, RefreshCw, Search, PenLine,
} from 'lucide-react'


type Offering = {
  id: number
  filename: string | null
  title: string | null
  offering_date: string | null
  date_conf: string | null
  general: number
  cash: number
  sunday_school: number
  building_fund: number
  misc: number
  notes: string | null
  report_notes: string | null
  scan_data: string | null
  status: string
  image_path: string | null
  created_at: string
  scan_error: string | null
  source_type: string | null
}

interface ScanSection {
  denominations?: Record<string, number>
  items?: Array<{ amount: number; count: number; description?: string | null }>
  expr?: string
  total?: number
}

interface ScanData {
  sections?: Record<string, ScanSection>
  categories?: Record<string, { value: number }>
  total?: number
  notes?: string
  slip_notes?: string
}

const SECTION_LABELS: Record<string, { label: string; catKey: string }> = {
  general_cash: { label: 'Cash (Denominations)', catKey: 'cash' },
  general_checks: { label: 'General (Checks)', catKey: 'general' },
  sunday_school_cash: { label: 'Sunday School', catKey: 'sunday_school' },
  building_fund_checks: { label: 'Building Fund', catKey: 'building_fund' },
  other_checks: { label: 'Miscellaneous', catKey: 'misc' },
}

const DENOM_ORDER = ['100', '50', '20', '10', '5', '2', '1']

function parseScanData(raw: string | Record<string, unknown> | null): ScanData | null {
  if (!raw) return null
  try {
    if (typeof raw === 'string') {
      const parsed = JSON.parse(raw)
      // Handle double-encoded JSON (string inside string)
      if (typeof parsed === 'string') return JSON.parse(parsed) as ScanData
      return parsed as ScanData
    }
    return raw as unknown as ScanData
  } catch {
    return null
  }
}

interface SectionBreakdownProps {
  sectionKey: string
  section: ScanSection
  editing?: boolean
  onUpdate?: (updated: ScanSection) => void
}

function SectionBreakdown({ sectionKey, section, editing, onUpdate }: SectionBreakdownProps) {
  const isDenom = !!section.denominations
  const label = SECTION_LABELS[sectionKey]?.label || sectionKey

  const computeTotal = (sec: ScanSection) => {
    if (sec.denominations) {
      return DENOM_ORDER.reduce((sum, d) => sum + (parseInt(d) * (sec.denominations![d] || 0)), 0)
    }
    if (sec.items) {
      return sec.items.reduce((sum, item) => sum + (item.amount || 0) * (item.count || 1), 0)
    }
    return sec.total || 0
  }

  const currentTotal = computeTotal(section)

  const updateDenom = (denom: string, count: number) => {
    if (!onUpdate) return
    const updated = { ...section, denominations: { ...section.denominations!, [denom]: count } }
    updated.total = computeTotal(updated)
    onUpdate(updated)
  }

  const updateItem = (index: number, field: 'amount' | 'count' | 'description', value: number | string) => {
    if (!onUpdate || !section.items) return
    const items = [...section.items]
    items[index] = { ...items[index], [field]: value }
    const updated = { ...section, items, total: items.reduce((s, i) => s + (i.amount || 0) * (i.count || 1), 0) }
    onUpdate(updated)
  }

  const addItem = () => {
    if (!onUpdate) return
    const items = [...(section.items || []), { amount: 0, count: 1, description: null }]
    onUpdate({ ...section, items, total: items.reduce((s, i) => s + (i.amount || 0) * (i.count || 1), 0) })
  }

  const removeItem = (index: number) => {
    if (!onUpdate || !section.items) return
    const items = section.items.filter((_, i) => i !== index)
    onUpdate({ ...section, items, total: items.reduce((s, i) => s + (i.amount || 0) * (i.count || 1), 0) })
  }

  return (
    <div className="rounded-lg border border-border/50 bg-background/50 p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        <span className="text-sm font-bold">${currentTotal.toFixed(2)}</span>
      </div>

      {isDenom && section.denominations && (
        <div className="space-y-0.5">
          {DENOM_ORDER.map(d => {
            const count = section.denominations![d] || 0
            if (!editing && count === 0) return null
            return (
              <div key={d} className="flex items-center justify-between px-1.5 py-0.5 bg-card rounded text-xs">
                <span className="text-muted w-8">${d}</span>
                <span className="flex items-center gap-1">
                  &times;
                  {editing ? (
                    <input type="number" min="0" value={count}
                      onChange={e => updateDenom(d, parseInt(e.target.value) || 0)}
                      className="w-12 px-1 py-0.5 text-center rounded border border-border bg-background text-xs" />
                  ) : (
                    <span>{count}</span>
                  )}
                  <span>= <strong>${(parseInt(d) * count).toFixed(0)}</strong></span>
                </span>
              </div>
            )
          })}
        </div>
      )}

      {!isDenom && section.items && (
        <div className="space-y-0.5">
          {section.items.map((item, i) => (
            <div key={i} className="space-y-1">
              <div className="flex items-center gap-1 px-1.5 py-0.5 bg-card rounded text-xs">
                <span className="text-muted w-5">#{i + 1}</span>
                {editing ? (
                  <>
                    <span>$</span>
                    <input type="number" min="0" step="0.01" value={item.amount || ''}
                      onChange={e => updateItem(i, 'amount', parseFloat(e.target.value) || 0)}
                      className="w-16 px-1 py-0.5 rounded border border-border bg-background text-xs" />
                    <span>&times;</span>
                    <input type="number" min="1" value={item.count || 1}
                      onChange={e => updateItem(i, 'count', parseInt(e.target.value) || 1)}
                      className="w-10 px-1 py-0.5 text-center rounded border border-border bg-background text-xs" />
                    <span>= <strong>${((item.amount || 0) * (item.count || 1)).toFixed(0)}</strong></span>
                    <button onClick={() => removeItem(i)} className="ml-auto text-muted hover:text-destructive cursor-pointer text-[10px]">&times;</button>
                  </>
                ) : (
                  <>
                    <span className="ml-auto">${item.amount} &times; {item.count} = <strong>${(item.amount * item.count).toFixed(0)}</strong></span>
                    {item.description && <span className="ml-1 text-[10px] text-primary">*</span>}
                  </>
                )}
              </div>
              {editing && (
                <input
                  type="text"
                  placeholder="Description (optional, e.g., Harvest Festival)"
                  value={item.description || ''}
                  onChange={e => updateItem(i, 'description', e.target.value)}
                  className="w-full px-1.5 py-0.5 text-[10px] rounded border border-border/50 bg-background/50 placeholder:text-muted-foreground/50"
                />
              )}
              {!editing && item.description && (
                <div className="px-1.5 py-0.5 text-[10px] text-muted italic">
                  <span className="text-primary">*</span> {item.description}
                </div>
              )}
            </div>
          ))}
          {editing && (
            <button onClick={addItem}
              className="w-full text-[10px] text-primary hover:underline cursor-pointer py-0.5">
              + Add entry
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function MonthCalendar({ year, month, offerings, onSelectDate, selectedId }: {
  year: number
  month: number
  offerings: Offering[]
  onSelectDate: (id: number) => void
  selectedId: number | null
}) {
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)
  const startPad = firstDay.getDay()
  const totalDays = lastDay.getDate()
  const today = new Date()

  const parseDate = (d: string | null): Date | null => {
    if (!d) return null
    const slash = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    if (slash) return new Date(+slash[3], +slash[1] - 1, +slash[2])
    const iso = d.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3])
    return null
  }

  const total = (o: Offering) =>
    (o.general || 0) + (o.cash || 0) + (o.sunday_school || 0) + (o.building_fund || 0) + (o.misc || 0)

  // Map offerings by date
  const offeringByDate = new Map<string, Offering>()
  const amountByDate = new Map<string, number>()
  for (const o of offerings) {
    const d = parseDate(o.offering_date)
    if (!d) continue
    offeringByDate.set(d.toDateString(), o)
    amountByDate.set(d.toDateString(), (amountByDate.get(d.toDateString()) || 0) + total(o))
  }

  // Missing Sundays
  const missingSundays = new Set<string>()
  for (let d = 1; d <= totalDays; d++) {
    const date = new Date(year, month, d)
    if (date.getDay() === 0 && date <= today && !offeringByDate.has(date.toDateString())) {
      missingSundays.add(date.toDateString())
    }
  }

  const days: Array<{ day: number; date: Date; isSunday: boolean; offering: Offering | null; isMissing: boolean; isToday: boolean; isFuture: boolean; isSelected: boolean }> = []
  for (let d = 1; d <= totalDays; d++) {
    const date = new Date(year, month, d)
    const key = date.toDateString()
    const offering = offeringByDate.get(key) || null
    days.push({
      day: d,
      date,
      isSunday: date.getDay() === 0,
      offering,
      isMissing: missingSundays.has(key),
      isToday: key === today.toDateString(),
      isFuture: date > today,
      isSelected: offering?.id === selectedId,
    })
  }

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="grid grid-cols-7 text-center text-[10px] text-muted font-medium border-b border-border bg-card">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
          <div key={d} className={`py-1.5 ${d === 'Sun' ? 'text-primary font-bold' : ''}`}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 text-center">
        {Array.from({ length: startPad }).map((_, i) => (
          <div key={`pad-${i}`} className="py-2" />
        ))}
        {days.map(({ day, date, isSunday, offering, isMissing, isToday, isFuture, isSelected }) => {
          const t = amountByDate.get(date.toDateString()) || 0
          return (
            <div
              key={day}
              onClick={() => offering && onSelectDate(offering.id)}
              className={`py-1.5 px-0.5 text-xs transition-colors relative ${
                offering ? 'cursor-pointer hover:bg-primary/10' : ''
              } ${isToday ? 'ring-1 ring-primary ring-inset' : ''} ${
                isFuture ? 'opacity-30' : ''
              } ${isSelected ? 'bg-primary/15' : ''}`}
            >
              <div className={`${isSunday ? 'font-bold' : ''} ${
                offering ? 'text-success' : isMissing ? 'text-warning' : isSunday ? 'text-primary' : 'text-muted'
              }`}>
                {day}
              </div>
              {offering && (
                <div className={`text-[8px] font-medium truncate ${
                  offering.status === 'approved' ? 'text-success' : 'text-warning'
                }`}>
                  ${t.toFixed(0)}
                </div>
              )}
              {isMissing && (
                <div className="text-[8px] text-warning">missing</div>
              )}
              {isSunday && !offering && !isMissing && !isFuture && (
                <div className="w-1.5 h-1.5 rounded-full bg-primary/30 mx-auto mt-0.5" />
              )}
            </div>
          )
        })}
      </div>
      <div className="flex items-center justify-center gap-4 py-1.5 border-t border-border text-[9px] text-muted">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-success" /> Approved</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-warning" /> Pending</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-primary/30" /> Sunday</span>
      </div>
    </div>
  )
}

export function ReviewPage() {
  const { appUser } = useAuth()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const offeringIdParam = searchParams.get('id')
  const cameFromReports = offeringIdParam !== null

  const [selectedId, setSelectedId] = useState<number | null>(offeringIdParam ? parseInt(offeringIdParam) : null)
  const [editMode, setEditMode] = useState(false)
  const [editValues, setEditValues] = useState<Partial<Offering>>({})
  const [showNotes, setShowNotes] = useState(false)
  const [viewMode, setViewMode] = useState<'pending' | 'approved'>(
    offeringIdParam && searchParams.get('view') !== 'pending' ? 'approved' : 'pending')
  const [filterMonth, setFilterMonth] = useState<number | null>(null) // null = all
  const [filterYear, setFilterYear] = useState(new Date().getFullYear())
  const [filterText, setFilterText] = useState('')

  const parseDate = (d: string | null): Date | null => {
    if (!d) return null
    const slash = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    if (slash) return new Date(+slash[3], +slash[1] - 1, +slash[2])
    const iso = d.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3])
    return null
  }

  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

  const { data: rawOfferings, isLoading } = useQuery({
    queryKey: ['offerings', viewMode],
    queryFn: () => fetchAllRows<Offering>((from, to) => {
      const query = supabase.from('offerings').select('*')
      const filtered = viewMode === 'pending'
        ? query.in('status', ['uploaded', 'scanned', 'pending', 'scan_error'])
        : query.eq('status', 'approved')
      return filtered.order('created_at', { ascending: false }).order('id').range(from, to)
    }),
  })

  // Compute available years from data (always include current year)
  const availableYears = useMemo(() => {
    const years = new Set<number>()
    years.add(new Date().getFullYear())
    for (const o of rawOfferings || []) {
      const d = parseDate(o.offering_date)
      if (d) years.add(d.getFullYear())
    }
    return Array.from(years).sort((a, b) => b - a)
  }, [rawOfferings])

  // Auto-detect year: if selected year has no data, switch to most recent year with data
  useEffect(() => {
    if (!rawOfferings || rawOfferings.length === 0) return
    const hasSelectedYear = rawOfferings.some(o => {
      const d = parseDate(o.offering_date)
      return d && d.getFullYear() === filterYear
    })
    if (!hasSelectedYear) {
      const years = rawOfferings
        .map(o => parseDate(o.offering_date)?.getFullYear())
        .filter((y): y is number => !!y)
      if (years.length > 0) setFilterYear(Math.max(...years))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawOfferings])

  // Filter by year (always), month (when selected), and search text
  const offerings = useMemo(() => {
    let filtered = rawOfferings || []

    // Always filter by year; undated offerings shown only in "All months" view
    filtered = filtered.filter(o => {
      if (viewMode === 'pending') return true
      const d = parseDate(o.offering_date)
      if (!d) return filterMonth === null
      if (d.getFullYear() !== filterYear) return false
      if (filterMonth !== null && d.getMonth() !== filterMonth) return false
      return true
    })

    if (filterText) {
      const q = filterText.toLowerCase()
      filtered = filtered.filter(o =>
        (o.offering_date || '').toLowerCase().includes(q) ||
        (o.filename || '').toLowerCase().includes(q) ||
        (o.notes || '').toLowerCase().includes(q)
      )
    }

    // Sort by date descending
    filtered.sort((a, b) => {
      const da = parseDate(a.offering_date)?.getTime() || 0
      const db = parseDate(b.offering_date)?.getTime() || 0
      return db - da
    })

    return filtered
  }, [rawOfferings, filterMonth, filterYear, filterText, viewMode])

  // When selectedId doesn't match any offering in current view, auto-select first
  const matchedOffering = offerings?.find(o => o.id === selectedId)
  const selected = matchedOffering || offerings?.[0] || null
  const scanData = parseScanData(selected?.scan_data ?? null)

  // Auto-select first offering when view/filter changes and no match
  useEffect(() => {
    if (offerings && offerings.length > 0 && !matchedOffering) {
      setSelectedId(offerings[0].id)
    }
  }, [offerings, matchedOffering])

  // A linked offering may be from another year: show that year and keep it selected.
  // Declared after the auto-select effects so that it has the last word.
  const linkApplied = useRef(false)
  useEffect(() => {
    if (linkApplied.current || !offeringIdParam || !rawOfferings) return
    const linked = rawOfferings.find(o => o.id === parseInt(offeringIdParam))
    if (!linked) return
    linkApplied.current = true
    const d = parseDate(linked.offering_date)
    if (d) setFilterYear(d.getFullYear())
    setSelectedId(linked.id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawOfferings])

  // Image zoom state
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const isPanning = useRef(false)
  const panStart = useRef({ x: 0, y: 0 })
  const imageContainerRef = useRef<HTMLDivElement>(null)

  // Attach wheel listener as non-passive to allow preventDefault (avoids console warnings)
  useEffect(() => {
    const el = imageContainerRef.current
    if (!el) return
    const handler = (e: WheelEvent) => {
      e.preventDefault()
      setZoom(z => Math.max(0.5, Math.min(5, z - e.deltaY * 0.002)))
    }
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [selected?.id])

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (zoom <= 1) return
    isPanning.current = true
    panStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y }
  }, [zoom, pan])

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isPanning.current) return
    setPan({ x: e.clientX - panStart.current.x, y: e.clientY - panStart.current.y })
  }, [])

  const handleMouseUp = useCallback(() => { isPanning.current = false }, [])

  const resetZoom = () => { setZoom(1); setPan({ x: 0, y: 0 }) }

  // Image URL: public URL for local dev, signed URL for cloud
  const isLocalDev = import.meta.env.VITE_SUPABASE_URL?.includes('127.0.0.1') || import.meta.env.VITE_SUPABASE_URL?.includes('localhost')

  // For local dev, compute public URL directly (synchronous, no query needed)
  // Add selected.id as cache-buster to ensure URL changes when offering changes
  const localImageUrl = selected?.image_path && isLocalDev
    ? supabase.storage.from('offering-images').getPublicUrl(selected.image_path).data.publicUrl + `?v=${selected.id}`
    : null

  // For cloud, use signed URL via query
  // - gate on appUser so we don't try before auth is restored on launch
  // - throw errors so React Query can retry (returning null silently prevents retry)
  // - staleTime 50min: signed URLs last 60min, avoid unnecessary refetches
  const { data: cloudImageUrl, isFetching: isImageFetching } = useQuery({
    queryKey: ['offering-image-signed', selected?.image_path],
    queryFn: async () => {
      if (!selected?.image_path) return null
      const { data, error } = await supabase.storage
        .from('offering-images')
        .createSignedUrl(selected.image_path, 3600)
      if (error) throw error
      return data?.signedUrl || null
    },
    enabled: !!selected?.image_path && !isLocalDev && !!appUser,
    retry: 3,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    staleTime: 50 * 60 * 1000,
  })

  const imageUrl = isLocalDev ? localImageUrl : cloudImageUrl
  const isImageLoading = !isLocalDev && !!selected?.image_path && isImageFetching && !cloudImageUrl

  const refreshImage = () => {
    queryClient.invalidateQueries({ queryKey: ['offering-image-signed', selected?.image_path] })
  }

  const approveMutation = useMutation({
    mutationFn: async (id: number) => {
      const { error } = await supabase
        .from('offerings')
        .update({
          status: 'approved',
          locked: 1,
          locked_at: new Date().toISOString(),
          approved_by_email: appUser?.email || null,
        })
        .eq('id', id)
      if (error) throw error
      const o = offerings?.find(o => o.id === id)
      logActivity(appUser?.email || null, 'approve',
        `Approved ${o?.filename || `offering #${id}`}`, 'offering', id)
      return id
    },
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: ['offerings'] })
      setSelectedId(null)
      setEditMode(false)
      // Trigger auto-email in background (fire-and-forget)
      getBackendUrl().then(url =>
        fetch(`${url}/api/automation/auto-email`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ offering_id: id }),
        }).catch(() => {})
      )
    },
  })

  // Delete offering permanently (including image from storage and linked checks)
  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const o = offerings?.find(o => o.id === id)
      // Delete image from storage
      if (o?.image_path) {
        await supabase.storage.from('offering-images').remove([o.image_path])
      }
      // Delete offering (CASCADE deletes offering_checks)
      const { error } = await supabase.from('offerings').delete().eq('id', id)
      if (error) throw error
      logActivity(appUser?.email || null, 'delete',
        `Deleted ${o?.filename || `offering #${id}`}`, 'offering', id)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['offerings'] })
      queryClient.invalidateQueries({ queryKey: ['offering-checks'] })
      setSelectedId(null)
      setEditMode(false)
    },
  })

  const saveMutation = useMutation({
    mutationFn: async ({ id, values, sections }: { id: number; values: Partial<Offering>; sections: Record<string, ScanSection> }) => {
      // Rebuild scan_data from edited sections
      const updatedScanData: Record<string, unknown> = {
        sections,
        categories: {},
        total: 0,
      }
      const previous = parseScanData(offerings?.find(o => o.id === id)?.scan_data ?? null)
      if (previous?.notes) updatedScanData.notes = previous.notes
      if (previous?.slip_notes) updatedScanData.slip_notes = previous.slip_notes
      let total = 0
      for (const [sk, sec] of Object.entries(sections)) {
        const catKey = SECTION_LABELS[sk]?.catKey
        if (catKey && sec.total) {
          (updatedScanData.categories as Record<string, unknown>)[catKey] = { value: sec.total }
          total += sec.total
        }
      }
      updatedScanData.total = total

      const { error } = await supabase
        .from('offerings')
        .update({
          title: values.title,
          offering_date: values.offering_date,
          date_conf: 'high',
          general: values.general,
          cash: values.cash,
          sunday_school: values.sunday_school,
          building_fund: values.building_fund,
          misc: values.misc,
          notes: values.notes,
          report_notes: values.report_notes || null,
          scan_data: Object.keys(sections).length > 0 ? JSON.stringify(updatedScanData) : undefined,
          modified_at: new Date().toISOString(),
        })
        .eq('id', id)
      if (error) throw error

      // A check image has one check whose amount is the offering's category total
      const { data: linked } = await supabase.from('offering_checks').select('id').eq('offering_id', id)
      const category = Number(values.building_fund) > 0 ? 'building_fund' : Number(values.general) > 0 ? 'general' : null
      if (linked?.length === 1 && category) {
        const { error: checkError } = await supabase.from('offering_checks')
          .update({ amount: Number(values[category]), category, modified_at: new Date().toISOString() })
          .eq('id', linked[0].id)
        if (checkError) throw checkError
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['offerings'] })
      queryClient.invalidateQueries({ queryKey: ['offering-checks'] })
      setEditMode(false)
    },
  })

  // Rescan mutation
  const rescanMutation = useMutation({
    mutationFn: async (id: number) => {
      const resp = await fetch(`${await getBackendUrl()}/api/scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offering_id: id }),
      })
      const data = await resp.json()
      if (!data.success) throw new Error(data.error || data.detail || 'Scan failed')
      return data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['offerings'] })
      const o = offerings?.find(o => o.id === selected?.id)
      logActivity(appUser?.email || null, 'rescan',
        `Rescanned ${o?.filename || `offering #${selected?.id}`}`, 'offering', selected?.id)
    },
  })

  // Editable scan sections (line-item editing)
  const [editSections, setEditSections] = useState<Record<string, ScanSection>>({})

  const updateSection = (sectionKey: string, updated: ScanSection) => {
    setEditSections(prev => ({ ...prev, [sectionKey]: updated }))
    // Also update the category total from the section
    const catKey = SECTION_LABELS[sectionKey]?.catKey
    if (catKey) {
      setEditValues(prev => ({ ...prev, [catKey]: updated.total || 0 }))
    }
  }

  // Convert MM/DD/YYYY to YYYY-MM-DD for HTML date input
  const toIsoDate = (d: string | null): string => {
    if (!d) return ''
    const slash = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    if (slash) return `${slash[3]}-${slash[1].padStart(2, '0')}-${slash[2].padStart(2, '0')}`
    if (/^\d{4}-\d{2}-\d{2}/.test(d)) return d.substring(0, 10)
    return d
  }

  const startEdit = () => {
    if (!selected) return
    setEditValues({
      title: selected.title || '',
      offering_date: toIsoDate(selected.offering_date),
      general: selected.general,
      cash: selected.cash,
      sunday_school: selected.sunday_school,
      building_fund: selected.building_fund,
      misc: selected.misc,
      notes: selected.notes || '',
      report_notes: selected.report_notes || '',
    })
    // Initialize editable sections from scan_data (re-parse to ensure fresh)
    const freshScanData = parseScanData(selected.scan_data)
    const sections: Record<string, ScanSection> = {}
    if (freshScanData?.sections) {
      for (const [k, v] of Object.entries(freshScanData.sections)) {
        sections[k] = { ...v }
      }
    }
    setEditSections(sections)
    setEditMode(true)
  }

  const handleSave = () => {
    if (!selected) return
    saveMutation.mutate({ id: selected.id, values: editValues, sections: editSections })
  }

  const total = (o: Offering | Partial<Offering>) =>
    (Number(o.general) || 0) + (Number(o.cash) || 0) + (Number(o.sunday_school) || 0) +
    (Number(o.building_fund) || 0) + (Number(o.misc) || 0)

  const currentIndex = offerings?.findIndex(o => o.id === selected?.id) ?? -1
  const goPrev = () => { if (offerings && currentIndex > 0) { setSelectedId(offerings[currentIndex - 1].id); setEditMode(false); resetZoom() } }
  const goNext = () => { if (offerings && currentIndex < offerings.length - 1) { setSelectedId(offerings[currentIndex + 1].id); setEditMode(false); resetZoom() } }

  const amountFields = [
    { key: 'general', label: 'General (Checks)', sectionKey: 'general_checks' },
    { key: 'cash', label: 'Cash (Denominations)', sectionKey: 'general_cash' },
    { key: 'sunday_school', label: 'Sunday School', sectionKey: 'sunday_school_cash' },
    { key: 'building_fund', label: 'Building Fund', sectionKey: 'building_fund_checks' },
    { key: 'misc', label: 'Miscellaneous', sectionKey: 'other_checks' },
  ]

  return (
    <div className="space-y-4">
      {/* Header: title + view toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {cameFromReports && (
            <button onClick={() => navigate('/reports')}
              className="p-2 rounded-lg border border-border hover:bg-muted-foreground/10 cursor-pointer"
              title="Back to Reports">
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
          <div>
          <h1 className="text-2xl font-bold">Review</h1>
          <div className="flex items-center gap-2 mt-1">
            <button onClick={() => { setViewMode('pending'); setSelectedId(null); setEditMode(false); setFilterMonth(null) }}
              className={`text-xs px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                viewMode === 'pending' ? 'bg-warning/10 text-warning font-medium' : 'text-muted hover:text-foreground'
              }`}>
              Pending
            </button>
            <button onClick={() => { setViewMode('approved'); setSelectedId(null); setEditMode(false) }}
              className={`text-xs px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                viewMode === 'approved' ? 'bg-success/10 text-success font-medium' : 'text-muted hover:text-foreground'
              }`}>
              Approved
            </button>
          </div>
          </div>
        </div>
        {offerings && offerings.length > 0 && (
          <div className="flex items-center gap-2">
            <button onClick={goPrev} disabled={currentIndex <= 0}
              className="p-2 rounded-lg border border-border hover:bg-muted-foreground/10 disabled:opacity-30 cursor-pointer">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm text-muted">{currentIndex + 1} / {offerings.length}</span>
            <button onClick={goNext} disabled={currentIndex >= offerings.length - 1}
              className="p-2 rounded-lg border border-border hover:bg-muted-foreground/10 disabled:opacity-30 cursor-pointer">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Filter bar: year selector + month pills + search */}
      <div className="flex items-center gap-2 flex-wrap">
        {viewMode === 'approved' && <>
        <select value={filterYear} onChange={e => setFilterYear(Number(e.target.value))}
          className="text-[10px] px-1.5 py-1 rounded border border-border bg-background font-medium">
          {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <button onClick={() => setFilterMonth(null)}
          className={`text-[10px] px-2 py-1 rounded-full cursor-pointer transition-colors ${
            filterMonth === null ? 'bg-primary/10 text-primary font-medium' : 'text-muted hover:text-foreground'
          }`}>All</button>
        {MONTHS_SHORT.map((m, i) => (
          <button key={i} onClick={() => setFilterMonth(i)}
            className={`text-[10px] px-2 py-1 rounded-full cursor-pointer transition-colors ${
              filterMonth === i ? 'bg-primary/10 text-primary font-medium' : 'text-muted hover:text-foreground'
            }`}>{m}</button>
        ))}
        </>}
        <div className="relative flex-1 max-w-[200px] ml-auto">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted" />
          <input type="text" placeholder="Search..."
            value={filterText} onChange={e => setFilterText(e.target.value)}
            className="w-full pl-7 pr-2 py-1 text-xs rounded-lg border border-border bg-background" />
        </div>
        <span className="text-[10px] text-muted">{offerings?.length || 0} of {rawOfferings?.length || 0}</span>
      </div>

      {/* Offering navigator: calendar view when month selected, pills when "All" */}
      {offerings && offerings.length > 0 && (
        viewMode === 'approved' && filterMonth !== null ? (
          <MonthCalendar
            year={filterYear}
            month={filterMonth}
            offerings={offerings}
            selectedId={selected?.id ?? null}
            onSelectDate={(id) => { setSelectedId(id); setEditMode(false); resetZoom() }}
          />
        ) : offerings.length > 1 ? (
          <div className={offerings.length > 8
            ? 'flex flex-wrap gap-1'
            : 'flex gap-1 overflow-x-auto pb-1'
          }>
            {offerings.map(o => {
              const t = (o.general || 0) + (o.cash || 0) + (o.sunday_school || 0) + (o.building_fund || 0) + (o.misc || 0)
              const dateLabel = o.offering_date
                ? (o.offering_date.includes('/')
                  ? o.offering_date.replace(`/${new Date().getFullYear()}`, '') // year shown only for other years
                  : o.offering_date.replace(`${new Date().getFullYear()}-`, ''))
                : (o.filename?.substring(0, 8) || '?')
              return (
                <button key={o.id} onClick={() => { setSelectedId(o.id); setEditMode(false); resetZoom() }}
                  className={`flex-shrink-0 px-2 py-1 rounded text-[10px] border transition-colors cursor-pointer ${
                    selected?.id === o.id
                      ? 'border-primary bg-primary/10 text-primary font-medium'
                      : 'border-border hover:border-primary/30 text-muted'
                  }`}>
                  {dateLabel}{t > 0 ? ` $${t.toFixed(0)}` : ''}
                </button>
              )
            })}
          </div>
        ) : null
      )}

      {isLoading && (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
      )}

      {!isLoading && (!offerings || offerings.length === 0) && (
        <div className="rounded-xl border border-border bg-card p-10 text-center">
          <p className="text-muted">
            {viewMode === 'pending' ? 'No offerings pending review.' : 'No approved offerings yet.'}
          </p>
          {viewMode === 'pending' && (
            <Link to="/offerings" className="text-primary text-sm mt-2 inline-block hover:underline">Upload offering images</Link>
          )}
        </div>
      )}

      {selected && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Image preview with zoom */}
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-muted" />
                <span className="text-sm font-medium truncate">{selected.filename}</span>
              </div>
              <div className="flex items-center gap-2">
                {zoom !== 1 && (
                  <button onClick={resetZoom}
                    className="text-[10px] px-1.5 py-0.5 rounded border border-border hover:bg-muted-foreground/10 cursor-pointer">
                    {Math.round(zoom * 100)}% — Reset
                  </button>
                )}
                {!isLocalDev && selected.image_path && (
                  <button onClick={refreshImage} title="Refresh image"
                    className="p-1 rounded hover:bg-muted-foreground/10 cursor-pointer text-muted hover:text-foreground">
                    <RefreshCw className={`w-3.5 h-3.5 ${isImageFetching ? 'animate-spin' : ''}`} />
                  </button>
                )}
                <span className={`text-xs px-2 py-0.5 rounded-full ${
                  selected.status === 'scanned' ? 'bg-success/10 text-success' :
                  selected.status === 'uploaded' ? 'bg-warning/10 text-warning' :
                  'bg-muted-foreground/10 text-muted'
                }`}>
                  {selected.status}
                </span>
              </div>
            </div>
            <div
              ref={imageContainerRef}
              className="min-h-[400px] max-h-[700px] overflow-hidden bg-black/5 flex items-center justify-center select-none"
              style={{ cursor: zoom > 1 ? 'grab' : 'zoom-in' }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onClick={() => { if (zoom === 1) setZoom(2) }}
            >
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={selected.filename || ''}
                  draggable={false}
                  className="max-w-full max-h-[700px] object-contain transition-transform duration-100"
                  style={{
                    transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
                  }}
                />
              ) : (
                <div className="flex flex-col items-center gap-3">
                  {selected.source_type === 'manual' ? (
                    <>
                      <PenLine className="w-12 h-12 text-muted/30" />
                      <p className="text-muted/50 text-lg font-bold uppercase tracking-widest">Manual Entry</p>
                    </>
                  ) : isImageLoading ? (
                    <Loader2 className="w-6 h-6 animate-spin text-muted" />
                  ) : selected.image_path && !isLocalDev ? (
                    <>
                      <p className="text-muted text-sm">Image not available</p>
                      <button onClick={refreshImage}
                        className="flex items-center gap-1.5 text-xs text-primary hover:underline cursor-pointer">
                        <RefreshCw className="w-3 h-3" /> Retry
                      </button>
                    </>
                  ) : (
                    <p className="text-muted text-sm">No image available</p>
                  )}
                </div>
              )}
            </div>
            <div className="px-4 py-1.5 border-t border-border text-[10px] text-muted text-center">
              Scroll to zoom &middot; Click to zoom in &middot; Drag to pan
            </div>
          </div>

          {/* Details panel */}
          <div className="rounded-xl border border-border bg-card overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <span className="text-sm font-medium">Offering Details</span>
              <div className="flex items-center gap-1">
                {!editMode ? (
                  <button onClick={startEdit}
                    className="flex items-center gap-1 px-2 py-1 text-xs rounded border border-border hover:bg-muted-foreground/10 cursor-pointer">
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                ) : (
                  <>
                    <button onClick={() => setEditMode(false)}
                      className="flex items-center gap-1 px-2 py-1 text-xs rounded border border-border hover:bg-muted-foreground/10 cursor-pointer">
                      <RotateCcw className="w-3 h-3" /> Cancel
                    </button>
                    <button onClick={handleSave} disabled={saveMutation.isPending}
                      className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer">
                      <Save className="w-3 h-3" /> Save
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {/* Title */}
              <div>
                <label className="text-xs text-muted">Title</label>
                {editMode ? (
                  <input type="text" value={(editValues.title as string) || ''}
                    onChange={e => setEditValues(v => ({ ...v, title: e.target.value }))}
                    placeholder="e.g., CCI San Ramon Operation Kid to Kid"
                    className="w-full mt-1 px-3 py-1.5 text-sm rounded-lg border border-border bg-background" />
                ) : (
                  <p className="text-sm font-medium">
                    {selected.title || 'CCI SanRamon Weekly Offering'}
                  </p>
                )}
              </div>

              {/* Date */}
              <div>
                <label className="text-xs text-muted">Date</label>
                {editMode ? (
                  <input type="date" value={editValues.offering_date || ''}
                    onChange={e => setEditValues(v => ({ ...v, offering_date: e.target.value }))}
                    className="w-full mt-1 px-3 py-1.5 text-sm rounded-lg border border-border bg-background" />
                ) : (
                  <p className="text-sm font-medium">
                    {selected.offering_date || 'Not set'}
                    {selected.date_conf && <span className="text-xs text-muted ml-2">({selected.date_conf})</span>}
                  </p>
                )}
              </div>

              {/* Amount fields with breakdown */}
              {amountFields.map(({ key, label, sectionKey }) => {
                const section = editMode ? editSections[sectionKey] : scanData?.sections?.[sectionKey]
                const value = editMode
                  ? (editValues[key as keyof typeof editValues] as number ?? 0)
                  : (Number(selected[key as keyof Offering]) || 0)

                return (
                  <div key={key}>
                    {section ? (
                      <SectionBreakdown
                        sectionKey={sectionKey}
                        section={section}
                        editing={editMode}
                        onUpdate={editMode ? (updated) => updateSection(sectionKey, updated) : undefined}
                      />
                    ) : value > 0 ? (
                      <div>
                        <label className="text-xs text-muted">{label}</label>
                        {editMode ? (
                          <input type="number" step="0.01"
                            value={value}
                            onChange={e => setEditValues(v => ({ ...v, [key]: parseFloat(e.target.value) || 0 }))}
                            className="w-full mt-1 px-3 py-1.5 text-sm rounded-lg border border-border bg-background" />
                        ) : (
                          <p className="text-sm font-medium">${value.toFixed(2)}</p>
                        )}
                      </div>
                    ) : null}
                  </div>
                )
              })}

              {/* Total */}
              <div className="pt-2 border-t border-border">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-muted">Total</label>
                  <p className="text-lg font-bold text-primary">
                    ${(editMode ? total(editValues) : total(selected)).toFixed(2)}
                  </p>
                </div>
              </div>

              {/* Notes toggle */}
              {(selected.notes || scanData?.notes) && (
                <div>
                  {editMode ? (
                    <div>
                      <label className="text-xs text-muted">Notes</label>
                      <textarea value={(editValues.notes as string) || ''}
                        onChange={e => setEditValues(v => ({ ...v, notes: e.target.value }))}
                        rows={3}
                        className="w-full mt-1 px-3 py-1.5 text-sm rounded-lg border border-border bg-background resize-none" />
                    </div>
                  ) : (
                    <div>
                      <button onClick={() => setShowNotes(!showNotes)}
                        className="flex items-center gap-1 text-xs text-muted hover:text-foreground cursor-pointer">
                        <FileText className="w-3 h-3" />
                        {showNotes ? 'Hide' : 'Show'} AI Notes
                      </button>
                      {showNotes && (
                        <div className="mt-2 p-3 rounded-lg bg-background/50 border border-border/50 text-xs text-muted whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
                          {scanData?.notes || selected.notes}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {scanData?.slip_notes && (
                <div>
                  <label className="text-xs text-muted">Notes from slip</label>
                  <p className="text-sm whitespace-pre-wrap">{scanData.slip_notes}</p>
                </div>
              )}

              {/* Additional note for emails and reports */}
              {editMode ? (
                <div>
                  <label className="text-xs text-muted">Additional note (can be included in emails and reports)</label>
                  <textarea value={(editValues.report_notes as string) || ''}
                    onChange={e => setEditValues(v => ({ ...v, report_notes: e.target.value }))}
                    rows={3} placeholder={'Start a line with "- " for a bullet. Type ^1 for a superscript. <b>, <i> and <u> also work.'}
                    className="w-full mt-1 px-3 py-1.5 text-sm rounded-lg border border-border bg-background resize-none" />
                </div>
              ) : selected.report_notes ? (
                <div>
                  <label className="text-xs text-muted">Additional note</label>
                  <p className="text-sm whitespace-pre-wrap">{selected.report_notes}</p>
                </div>
              ) : null}

              {/* Scan/rescan errors */}
              {selected.scan_error && (
                <div className="p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                  {selected.scan_error}
                </div>
              )}
              {rescanMutation.error && (
                <div className="p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                  Rescan failed: {(rescanMutation.error as Error).message}
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="px-4 py-3 border-t border-border flex gap-2">
              {selected.source_type !== 'manual' && (
                <button onClick={() => rescanMutation.mutate(selected.id)}
                  disabled={rescanMutation.isPending}
                  className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-border text-sm hover:bg-muted-foreground/10 transition-colors cursor-pointer disabled:opacity-50">
                  {rescanMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  Rescan
                </button>
              )}
              {selected.status !== 'approved' ? (
                <button onClick={() => approveMutation.mutate(selected.id)} disabled={approveMutation.isPending}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-success text-white font-medium text-sm hover:bg-success/90 transition-colors cursor-pointer disabled:opacity-50">
                  {approveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                  Approve
                </button>
              ) : (
                <span className="flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-success/10 text-success text-sm">
                  <CheckCircle className="w-4 h-4" />
                  Approved
                </span>
              )}
              {/* Delete: always for admin, only pending for operators */}
              {(appUser?.role === 'admin' || selected.status !== 'approved') && (
                <button
                  onClick={() => deleteMutation.mutate(selected.id)}
                  disabled={deleteMutation.isPending}
                  className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-destructive text-sm hover:bg-destructive/10 transition-colors cursor-pointer disabled:opacity-50"
                  title="Delete"
                >
                  {deleteMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
