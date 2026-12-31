import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseAmount } from '../src/lib/amounts.ts'
import { parseOfferingDate, localIsoDate, dateTime } from '../src/lib/dates.ts'

test('amounts accept commas, dollar signs and expressions', () => {
  assert.equal(parseAmount('1,000'), 1000)
  assert.equal(parseAmount('$1,250.50'), 1250.5)
  assert.equal(parseAmount('10x2 + 100*5'), 520)
  assert.equal(parseAmount('-50'), -50)
  assert.equal(parseAmount(''), 0)
})

test('unreadable amounts are rejected, not partly counted', () => {
  for (const bad of ['10x2+abc', '12O', '5-', '10x']) assert.equal(parseAmount(bad), null)
})

test('both stored date formats sort correctly', () => {
  assert.equal(parseOfferingDate('12/27/2026')?.getTime(), parseOfferingDate('2026-12-27')?.getTime())
  assert.ok(dateTime('02/01/2026') < dateTime('2026-11-01'))
})

test('today is the local date', () => {
  assert.equal(localIsoDate(new Date(2026, 11, 30, 23, 30)), '2026-12-30')
})
