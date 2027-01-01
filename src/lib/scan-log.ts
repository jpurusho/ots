// Rows for the Scan Log: every record in date order, with the things worth checking against the slip.
import { parseOfferingDate } from './dates.ts'
import { weekStart } from './periods.ts'

export type ScanRow<T> =
  | { item: T; date: Date | null; flags: string[] }
  | { item?: undefined; date: Date; flags: string[] }

const key = (d: Date) => d.toDateString()
const short = (d: Date) => `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/**
 * Records of one year (plus undated ones), newest first, with a row for each Sunday up to
 * `today` that has no record. A weekday or shared date is pointed at a missing Sunday nearby,
 * which is the usual sign of a date written wrongly on the slip.
 */
export function scanLog<T extends { offering_date: string | null; date_conf?: string | null }>(
  items: T[], year: number, today = new Date(),
): ScanRow<T>[] {
  const all = items.map(item => ({ item, date: parseOfferingDate(item.offering_date) }))
  const counts = new Map<string, number>()
  for (const { date } of all) if (date) counts.set(key(date), (counts.get(key(date)) || 0) + 1)

  const missing: Date[] = []
  const first = new Date(year, 0, 1)
  for (let d = addDays(first, (7 - first.getDay()) % 7); d.getFullYear() === year && d <= today; d = addDays(d, 7)) {
    if (!counts.has(key(d))) missing.push(d)
  }
  const missingKeys = new Set(missing.map(key))

  const rows: ScanRow<T>[] = all
    .filter(({ date }) => !date || date.getFullYear() === year)
    .map(({ item, date }) => {
      const flags: string[] = []
      if (!date) return { item, date, flags: ['No date'] }
      const shared = counts.get(key(date))!
      const sunday = date.getDay() === 0
      if (!sunday) flags.push('Not a Sunday')
      if (shared > 1) flags.push(`${shared} records on this date`)
      if (item.date_conf === 'check-year') flags.push('Check the year')
      if (!sunday || shared > 1) {
        const near = (sunday ? [addDays(date, -7), addDays(date, 7)] : [parseOfferingDate(weekStart(date))!])
          .filter(d => missingKeys.has(key(d)))
        if (near.length) flags.push(`No record for Sunday ${near.map(short).join(' or ')}`)
      }
      return { item, date, flags }
    })

  rows.push(...missing.map(date => ({ date, flags: ['No record for this Sunday'] })))
  // Undated records first, as they always need attention
  return rows.sort((a, b) => (b.date?.getTime() ?? Infinity) - (a.date?.getTime() ?? Infinity) || 0)
}
