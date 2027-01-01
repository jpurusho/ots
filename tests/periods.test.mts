import { test } from 'node:test'
import assert from 'node:assert/strict'
import { weekStart, weeklyTotals, yearsOf, yearTotal, fetchAllRows, dateSummary } from '../src/lib/periods.ts'

const items = [
  { offering_date: '12/27/2026', v: 10 },
  { offering_date: '2027-01-01', v: 5 },
  { offering_date: '01/03/2027', v: 7 },
  { offering_date: '2026-01-04', v: 1 },
  { offering_date: null, v: 100 },
]
const value = (i: { v: number }) => i.v

test('a week spanning New Year is one week', () => {
  assert.equal(weekStart(new Date(2027, 0, 1)), '2026-12-27')
  assert.deepEqual(weeklyTotals(items, value), [
    { week: '2026-01-04', total: 1 }, { week: '2026-12-27', total: 15 }, { week: '2027-01-03', total: 7 },
  ])
})

test('year totals split at December 31', () => {
  assert.deepEqual(yearsOf(items), [2026, 2027])
  assert.equal(yearTotal(items, 2026, value), 11)
  assert.equal(yearTotal(items, 2027, value), 12)
})

test('year to date compares the same days of each year', () => {
  assert.equal(yearTotal(items, 2026, value, new Date(2027, 0, 10)), 1)
})

test('reads past the 1000 row page', async () => {
  const all = Array.from({ length: 2300 }, (_, i) => i)
  const rows = await fetchAllRows<number>(async (from, to) => ({ data: all.slice(from, to + 1), error: null }))
  assert.equal(rows.length, 2300)
})

test('counts dates, not slips', () => {
  const slips = ['2026-01-04', '01/25/2026', '2026-01-25', '12/25/2026'].map(offering_date => ({ offering_date }))
  assert.equal(dateSummary(slips, 2), '3 offering dates · 2 of 4 Sundays · 1 other day')
  assert.equal(dateSummary(slips.slice(0, 1)), '1 offering date · 1 Sunday')
})
