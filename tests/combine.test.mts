import { test } from 'node:test'
import assert from 'node:assert/strict'
import { combineSameDate } from '../src/lib/combine.ts'

const slip = (id: number, offering_date: string, general: number) => ({
  id, offering_date, general, cash: 1, sunday_school: 0, building_fund: 0, misc: 0,
  filename: `${id}.jpg`, title: null, notes: null, report_notes: null, scan_data: null,
})

test('adds up two slips of one date, whatever the date format', () => {
  const [combined, single] = combineSameDate([slip(1, '01/25/2026', 100), slip(2, '2026-01-25', 50), slip(3, '2026-02-01', 7)])
  assert.equal(combined.general, 150)
  assert.equal(combined.cash, 2)
  assert.deepEqual(combined._groupedOfferings?.map(o => o.id), [1, 2])
  assert.equal(single._groupedOfferings, undefined)
})
