import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scanLog } from '../src/lib/scan-log.ts'

const today = new Date(2026, 0, 26)
const rec = (offering_date: string | null) => ({ offering_date })

test('a weekday date is pointed at the missing Sunday before it', () => {
  const rows = scanLog([rec('2026-01-08'), rec('01/11/2026'), rec('01/18/2026'), rec('01/25/2026')], 2026, today)
  const thursday = rows.find(r => r.date?.getDate() === 8)!
  assert.deepEqual(thursday.flags, ['Not a Sunday', 'No record for Sunday 01/04'])
  assert.equal(rows.filter(r => !r.item).length, 1)
})

test('shared dates, undated records and other years', () => {
  const rows = scanLog([rec('01/25/2026'), rec('2026-01-25'), rec(null), rec('12/28/2025'), rec('01/04/2026'), rec('01/11/2026')], 2026, today)
  assert.deepEqual(rows[0].flags, ['No date'])
  assert.deepEqual(rows[1].flags, ['2 records on this date', 'No record for Sunday 01/18'])
  assert.equal(rows.filter(r => r.item).length, 5)
})
