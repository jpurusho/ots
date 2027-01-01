import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Loader2, Image as ImageIcon, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { fetchAllRows, yearsOf } from '@/lib/periods'
import { scanLog } from '@/lib/scan-log'

interface Slip {
  id: number
  filename: string | null
  image_path: string | null
  offering_date: string | null
  date_conf: string | null
  status: string
  source_type: string | null
  general: number
  cash: number
  sunday_school: number
  building_fund: number
  misc: number
  created_at: string
}

const amount = (s: Slip) => (s.general || 0) + (s.cash || 0) + (s.sunday_school || 0) + (s.building_fund || 0) + (s.misc || 0)
const day = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'short', month: '2-digit', day: '2-digit', year: 'numeric' })

export function ScanLogPage() {
  const [year, setYear] = useState(new Date().getFullYear())
  const [onlyFlagged, setOnlyFlagged] = useState(false)
  const [preview, setPreview] = useState<{ slip: Slip; url: string } | null>(null)
  const [error, setError] = useState('')

  const { data: slips, isLoading } = useQuery({
    queryKey: ['offerings', 'scan-log'],
    queryFn: () => fetchAllRows<Slip>((from, to) => supabase
      .from('offerings')
      .select('id, filename, image_path, offering_date, date_conf, status, source_type, general, cash, sunday_school, building_fund, misc, created_at')
      .order('id')
      .range(from, to)),
  })

  const years = useMemo(() => [...new Set([new Date().getFullYear(), ...yearsOf(slips || [])])].sort((a, b) => b - a), [slips])
  const rows = useMemo(() => scanLog(slips || [], year), [slips, year])
  const flagged = rows.filter(r => r.flags.length > 0).length
  const shown = onlyFlagged ? rows.filter(r => r.flags.length > 0) : rows

  // Images are loaded only when asked for, to keep storage downloads small
  const showSlip = async (slip: Slip) => {
    setError('')
    const { data, error } = await supabase.storage.from('offering-images').createSignedUrl(slip.image_path!, 3600)
    if (error) setError(`Could not open ${slip.filename}: ${error.message}`)
    else setPreview({ slip, url: data.signedUrl })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-xl font-bold">Scan Log</h1>
        <select value={year} onChange={e => setYear(Number(e.target.value))}
          className="px-2 py-1 text-sm rounded-lg border border-border bg-background">
          {years.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-sm cursor-pointer">
          <input type="checkbox" checked={onlyFlagged} onChange={e => setOnlyFlagged(e.target.checked)} />
          Only show items to check ({flagged})
        </label>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
      ) : (
        <div className="rounded-xl border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-card text-muted text-left">
              <tr>
                <th className="px-3 py-2">Offering date</th>
                <th className="px-3 py-2">Slip</th>
                <th className="px-3 py-2">Added on</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">To check</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(row => row.item ? (
                <tr key={row.item.id} className="border-t border-border">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Link className="text-primary hover:underline"
                      to={`/review?id=${row.item.id}${row.item.status === 'approved' ? '' : '&view=pending'}`}>
                      {row.date ? day(row.date) : 'Not set'}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    {row.item.image_path ? (
                      <button onClick={() => showSlip(row.item!)} className="flex items-center gap-1.5 hover:underline cursor-pointer">
                        <ImageIcon className="w-3.5 h-3.5 text-muted" /> {row.item.filename || 'View'}
                      </button>
                    ) : (
                      <span className="text-muted">{row.item.source_type === 'manual' ? 'Manual entry' : 'No image'}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted">{new Date(row.item.created_at).toLocaleDateString('en-US')}</td>
                  <td className="px-3 py-2 text-right">${amount(row.item).toFixed(2)}</td>
                  <td className="px-3 py-2 text-muted">{row.item.status}</td>
                  <td className="px-3 py-2 text-warning">{row.flags.join(' · ')}</td>
                </tr>
              ) : (
                <tr key={row.date.toDateString()} className="border-t border-border bg-warning/5">
                  <td className="px-3 py-2 whitespace-nowrap">{day(row.date)}</td>
                  <td colSpan={4} />
                  <td className="px-3 py-2 text-warning">{row.flags.join(' · ')}</td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-muted">Nothing to show for {year}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6" onClick={() => setPreview(null)}>
          <div className="relative max-h-full max-w-3xl" onClick={e => e.stopPropagation()}>
            <button onClick={() => setPreview(null)} title="Close"
              className="absolute right-2 top-2 p-1 rounded-full bg-black/60 text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
            <img src={preview.url} alt={preview.slip.filename || 'Offering slip'} className="max-h-[85vh] object-contain rounded-lg" />
          </div>
        </div>
      )}
    </div>
  )
}
