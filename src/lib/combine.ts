// Merges offerings that share a date into one table row.
import { parseOfferingDate } from './dates.ts'

interface Combinable {
  offering_date: string | null
  filename: string | null
  title: string | null
  notes: string | null
  report_notes: string | null
  scan_data: unknown
  general: number
  cash: number
  sunday_school: number
  building_fund: number
  misc: number
}

/** `_groupedOfferings` keeps the originals, for their line items and notes. */
export function combineSameDate<T extends Combinable>(offerings: T[]): (T & { _groupedOfferings?: T[] })[] {
  const groups = new Map<string, T[]>()
  for (const o of offerings) {
    const key = parseOfferingDate(o.offering_date)?.toDateString() || o.offering_date || ''
    groups.set(key, [...(groups.get(key) || []), o])
  }
  return [...groups.values()].map(group => {
    if (group.length === 1) return group[0]
    const sum = (key: 'general' | 'cash' | 'sunday_school' | 'building_fund' | 'misc') =>
      group.reduce((total, o) => total + (o[key] || 0), 0)
    return {
      ...group[0], // the first record's id and date identify the row
      filename: group.map(o => o.filename).filter(Boolean).join(', '),
      title: group.map(o => o.title).filter(Boolean).join(' + ') || null,
      general: sum('general'),
      cash: sum('cash'),
      sunday_school: sum('sunday_school'),
      building_fund: sum('building_fund'),
      misc: sum('misc'),
      notes: group.map(o => o.notes).filter(Boolean).join(' | ') || null,
      report_notes: null,
      scan_data: null,
      _groupedOfferings: group,
    }
  })
}
