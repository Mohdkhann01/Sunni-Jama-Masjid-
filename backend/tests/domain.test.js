import test from 'node:test'
import assert from 'node:assert/strict'
import {
  amountPaise,
  localTime,
  parseEntry,
  parseSettings,
  totals,
  defaults,
  dateRange,
} from '../src/domain/accounts.js'
import { makePDF } from '../src/services/receipt.js'

test('Amounts are counted in integer paise and invalid inputs are rejected', () => {
  assert.equal(amountPaise('101.07'), 10107)
  assert.equal(amountPaise('1.2'), 120)
  for (const v of ['', '12.999', '1e2', '-32', '0', '1.', '₹10', 1.2, '12345678'])
    assert.throws(() => amountPaise(v))
})
test('IST midnight, calendar validation and invalid ranges', () => {
  assert.equal(localTime('2025-12-31T18:30:00Z'), '2026-01-01T00:00')
  assert.throws(() => dateRange({ from: '2025-02-29' }))
  assert.throws(() => dateRange({ from: '2025-02-01', to: '2025-01-31' }))
})
test('Manual entries validate fund, consent, method and time', () => {
  const e = {
    fund: 'masjid',
    type: 'income',
    party: 'Anonymous',
    purpose: 'Chanda',
    mode: 'Cash',
    amount: '301',
    when: '2024-02-29T23:59',
  }
  assert.equal(parseEntry(e).paise, 30100)
  assert.equal(parseEntry({ ...e, phone: '+91 9000000000' }).phone, '9000000000')
  for (const patch of [
    { consent: true },
    { fund: { $ne: null } },
    { mode: 'UPI' },
    { mode: 'Razorpay' },
    { type: 'fake' },
    { party: ' ' },
    { when: '2023-02-29T23:59' },
    { when: '2099-11-12T01:01' },
  ])
    assert.throws(() => parseEntry({ ...e, ...patch }))
})
test('Publication rules never reveal a hidden side through the balance', () => {
  const cfg = parseSettings({ ...defaults, showExpense: false, showFunds: false })
  const result = totals(
    [
      { when: '2025-04', fund: 'masjid', type: 'expense', paise: 500 },
      { when: '2025-03', fund: 'madrasa', type: 'income', paise: 400 },
    ],
    cfg
  )
  assert.deepEqual(result, { all: { income: 400 }, months: [{ month: '2025-03', all: { income: 400 } }] })
})
test('PDF generation includes local fonts and supports Indian text', async () => {
  const result = await makePDF({
    id: 'MSR-2025-0123456789AB',
    org: defaults,
    fund: 'masjid',
    type: 'income',
    when: '2025-01-01T00:00',
    party: 'परीक्षण',
    purpose: 'چندہ',
    paise: 1545,
    mode: 'Cash',
    status: 'posted',
  })
  assert.equal(result.subarray(0, 5).toString(), '%PDF-')
  assert.ok(result.length > 4000)
})

import { missingRazorFields, razorReady } from '../src/services/payments.js'
test('Razorpay setup identifies missing fields without exposing values', () => {
  const c = { RAZORPAY_KEY_ID: 'rzp_test_123', RAZORPAY_KEY_SECRET: 'private', RAZORPAY_WEBHOOK_SECRET: ' ' }
  assert.deepEqual(missingRazorFields(c), ['RAZORPAY_WEBHOOK_SECRET'])
  assert.equal(razorReady(c), false)
  c.RAZORPAY_WEBHOOK_SECRET = 'configured'
  assert.equal(razorReady(c), true)
  assert.deepEqual(missingRazorFields({ ...c, RAZORPAY_KEY_ID: 'invalid' }), ['RAZORPAY_KEY_ID'])
})

test('Batch dues keep separate receipts, refunds and zero-payment bills', async () => {
  const { balances } = await import('../src/routes/community.js')
  let calls = 0
  const db = {
    collection: () => ({
      find: (query) => {
        calls++
        assert.equal(query.status, 'posted')
        return {
          toArray: async () => [
            { dueId: 'a', type: 'income', paise: 900, id: '1' },
            { dueId: 'b', type: 'income', paise: 600, id: '2' },
            { dueId: 'a', type: 'expense', paise: 200, id: '3' },
          ],
        }
      },
    }),
  }
  const rows = await balances(
    db,
    ['a', 'b', 'c'].map((_id) => ({ _id, amount: 1000 }))
  )
  assert.deepEqual(
    rows.map((r) => r.outstanding),
    [300, 400, 1000]
  )
  assert.deepEqual(
    rows.map((r) => r.receipts),
    [['1', '3'], ['2'], []]
  )
  assert.equal(calls, 1)
})
