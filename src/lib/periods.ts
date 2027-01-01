// Grouping and paging helpers for reporting across weeks and years.
import { parseOfferingDate } from './dates.ts'

/** The Sunday that starts a date's week, as YYYY-MM-DD. Weeks can span two years. */
export function weekStart(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay())
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** One entry per week with the offerings of that week added together, oldest first. */
export function weeklyTotals<T extends { offering_date: string | null }>(items: T[], total: (item: T) => number) {
  const weeks = new Map<string, number>()
  for (const item of items) {
    const d = parseOfferingDate(item.offering_date)
    if (d) weeks.set(weekStart(d), (weeks.get(weekStart(d)) || 0) + total(item))
  }
  return [...weeks].map(([week, amount]) => ({ week, total: amount })).sort((a, b) => a.week.localeCompare(b.week))
}

export function yearsOf(items: { offering_date: string | null }[]): number[] {
  return [...new Set(items.flatMap(i => parseOfferingDate(i.offering_date)?.getFullYear() ?? []))].sort((a, b) => a - b)
}

/** Total for a year, optionally only up to the same month and day as `through`. */
export function yearTotal<T extends { offering_date: string | null }>(
  items: T[], year: number, total: (item: T) => number, through?: Date,
): number {
  const end = through ? new Date(year, through.getMonth(), through.getDate()) : new Date(year, 11, 31)
  return items.reduce((sum, item) => {
    const d = parseOfferingDate(item.offering_date)
    return d && d.getFullYear() === year && d <= end ? sum + total(item) : sum
  }, 0)
}

const PAGE = 1000

/** Supabase returns at most 1000 rows per request, so read page by page. The query must be ordered. */
export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...(data as T[]))
    if ((data as T[]).length < PAGE) return rows
  }
}
