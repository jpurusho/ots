/** offering_date is text: MM/DD/YYYY from older scans, YYYY-MM-DD from manual entry and edits. */
export function parseOfferingDate(d: string | null): Date | null {
  if (!d) return null
  const slash = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (slash) return new Date(+slash[3], +slash[1] - 1, +slash[2])
  const iso = d.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3])
  return null
}

export const dateTime = (d: string | null) => parseOfferingDate(d)?.getTime() ?? 0

/** Today as YYYY-MM-DD in local time (toISOString would give tomorrow on a US evening). */
export function localIsoDate(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
