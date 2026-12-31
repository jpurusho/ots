/**
 * Parse "250", "$1,250.50" or "10x2+100x5" (×, x, X or * multiply; + adds).
 * Returns null if any part is unreadable, so a typo can't silently change the total.
 */
export function parseAmount(expr: string): number | null {
  const cleaned = expr.replace(/[$,\s]/g, '')
  if (!cleaned) return 0
  const num = String.raw`(-?(?:\d+\.?\d*|\.\d+))`
  let total = 0
  for (const term of cleaned.split('+')) {
    const single = term.match(new RegExp(`^${num}$`))
    const product = term.match(new RegExp(`^${num}[×xX*]${num}$`))
    if (single) total += Number(single[1])
    else if (product) total += Number(product[1]) * Number(product[2])
    else return null
  }
  return total
}
