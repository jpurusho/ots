import { test } from 'node:test'
import assert from 'node:assert/strict'
import { amountBreakdown, noteLines, savedNote, formatNoteHtml, DEFAULT_NOTE_OPTIONS, type NotedOffering } from '../src/lib/report-notes.ts'

const totals = 'General: $1650.00 | Cash: $211.00 | Total: $1861.00'
const offering: NotedOffering = {
  id: 1, offering_date: '2026-12-27', general: 1650, cash: 211, sunday_school: 0, building_fund: 0, misc: 0,
  notes: `${totals}\n*1 Cash $40 - A & B`,
  report_notes: 'My title\n- item',
  scan_data: JSON.stringify({
    notes: 'Amount was smudged', slip_notes: 'For the youth trip',
    sections: { general_cash: { denominations: { 100: 1, 20: 5, 5: 2, 1: 1, 50: 0 } } },
  }),
}
const all = { ...DEFAULT_NOTE_OPTIONS, includeBreakdown: true, includeSlip: true, includeAi: true, includeAdditional: true }
const categories = ['general', 'cash'] as const

test('breakdown follows the current figures and lists bills', () => {
  assert.equal(amountBreakdown(offering, [...categories]),
    'General: $1650.00 | Cash: $211.00 | Total: $1861.00\nCash bills: $100 × 1, $20 × 5, $5 × 2, $1 × 1')
  assert.equal(amountBreakdown({ ...offering, general: 1700 }, ['general']), 'General: $1700.00 | Total: $1700.00')
})

test('bills that no longer add up are left out', () => {
  assert.ok(!amountBreakdown({ ...offering, cash: 300 }, ['cash']).includes('bills'))
})

test('AI notes drop the stored totals line and keep written comments', () => {
  assert.equal(savedNote(offering, 'ai'), 'Amount was smudged\n*1 Cash $40 - A & B')
  assert.equal(savedNote(offering, 'slip'), 'For the youth trip')
  assert.equal(savedNote({ ...offering, scan_data: null, notes: totals }, 'ai'), '')
})

test('lines are grouped into sections, additional notes as typed', () => {
  const lines = noteLines([offering], all, { categories: [...categories], periodNote: 'Year note' })
  assert.deepEqual(lines.filter(l => l.startsWith('<b>')), ['<b>Amount breakdown</b>', '<b>Notes</b>'])
  assert.deepEqual(lines.slice(-2), ['Year note', 'My title\n- item'])
})

test('nothing is printed when no option is ticked', () => {
  assert.deepEqual(noteLines([offering], DEFAULT_NOTE_OPTIONS, { categories: [...categories], periodNote: 'x' }), [])
})

test('dates prefix entries on reports', () => {
  const lines = noteLines([offering], { ...DEFAULT_NOTE_OPTIONS, includeSlip: true }, { categories: [], formatDate: () => '12/27' })
  assert.deepEqual(lines, ['<b>Notes</b>', '12/27 — For the youth trip'])
})

test('only basic tags become HTML', () => {
  assert.equal(formatNoteHtml('<b>x</b> ^1\n- y <script>'), '<b>x</b> <sup>1</sup><br>• y &lt;script&gt;')
})
