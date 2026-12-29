import { bill as rentalBill } from '../domain/rentals.js'
import { randomUUID } from 'node:crypto'
import {
  check,
  clean,
  amountPaise,
  parseEntry,
  identity,
  localTime,
  verification,
} from '../domain/accounts.js'
import { settings } from '../db/connection.js'
import { postEntry, entryView } from '../db/ledger.js'
import { requireAdmin } from '../middleware/security.js'
import { brandedPDF } from '../services/receipt.js'
import { limit } from '../middleware/rateLimit.js'

export const mask = (p) => (p ? '******' + p.slice(-4) : '—')
const initial = {
  notice: '',
  homeTitle: '',
  homeSubtitle: '',
  homeDescription: '',
  Fajr: '',
  Dhuhr: '',
  Asr: '',
  Maghrib: '',
  Isha: '',
  Jumuah: '',
  Zakat:
    'Zakat ke haqdar logon ka zikr Surah At-Tawbah mein hai. Ghar ka committee contribution Zakat se alag hai.',
  Sadaqah:
    'Allah ki raah mein kharch karne ki misaal ek daane se saat baaliyan ugne jaisi hai. Sadaqah se maal kam nahi hota.',
  Namaz: 'Namaz muqarrar waqt par farz hai. Namaz aur Zakat Islam ke buniyadi arkaan mein hain.',
}
export async function balances(db, bills) {
  if (!bills.length) return []
  const payments = await db
    .collection('entries')
    .find(
      { dueId: { $in: bills.map((b) => b._id) }, status: 'posted' },
      { projection: { dueId: 1, type: 1, paise: 1, id: 1 } }
    )
    .toArray()
  const totals = new Map()
  for (const row of payments) {
    const state = totals.get(row.dueId) || { paid: 0, receipts: [] }
    state.paid += row.type === 'income' ? row.paise : -row.paise
    state.receipts.push(row.id)
    totals.set(row.dueId, state)
  }
  return bills.map((d) => {
    const { paid, receipts } = totals.get(d._id) || { paid: 0, receipts: [] }
    return { ...d, paid, receipts, outstanding: d.amount - paid }
  })
}
export async function balance(db, d) {
  return (await balances(db, [d]))[0]
}
export async function reserve(db, id, user, input) {
  check(typeof id === 'string' && id.length < 100)
  const col = db.collection('dues'),
    d = await col.findOneAndUpdate(
      {
        _id: id,
        ...(user.role === 'admin' ? {} : { owner: user._id }),
        $or: [{ until: { $exists: false } }, { until: { $lt: new Date() } }],
      },
      { $set: { until: new Date(Date.now() + 300000), lock: randomUUID() } },
      { returnDocument: 'after' }
    )
  check(d, 'Due unavailable or checkout in progress.', 409)
  try {
    check(
      input.fund === d.fund && input.paise <= (await balance(db, d)).outstanding,
      'Check the fund and outstanding amount.',
      409
    )
    input.purpose = 'House contribution • ' + d.month
    return { dueId: id, dueLock: d.lock }
  } catch (e) {
    await release(db, { dueId: id, dueLock: d.lock })
    throw e
  }
}
export async function release(db, d) {
  if (d?.dueId)
    await db
      .collection('dues')
      .updateOne({ _id: d.dueId, lock: d.dueLock }, { $unset: { until: '', lock: '' } })
}
export function community(app, db, cfg) {
  const houses = db.collection('houses'),
    dues = db.collection('dues'),
    entries = db.collection('entries'),
    content = db.collection('community')
  app.get('/api/community', async (req, res) => {
    const admin = req.user.role === 'admin',
      linked = admin ? null : await houses.findOne({ linked: req.user._id, active: true }),
      filter = admin ? {} : { owner: { $in: [req.user._id, ...(linked ? [linked.owner] : [])] } }
    const reviews = await db
      .collection('confirmations')
      .find(
        { state: { $in: ['processing', 'pending'] }, ...(admin ? {} : { payer: req.user._id }) },
        { projection: { dueId: 1, rentalId: 1 } }
      )
      .toArray()
    const waiting = new Set(reviews.map((r) => r.dueId || r.rentalId).filter(Boolean))
    const bills = await dues.find(filter).sort({ month: -1 }).toArray()
    const inventory = await db
      .collection('inventory')
      .find(admin ? {} : { 'loans.member': req.user._id }, { projection: { loans: 1, fund: 1 } })
      .toArray()
    const loans = inventory.flatMap((i) =>
      i.loans
        .filter((l) => !l.cancelled && (admin || l.member === req.user._id))
        .map((l) => ({ ...l, fund: i.fund }))
    )
    const payments = await entries
      .find({ rentalId: { $in: loans.map((l) => l.id) }, status: 'posted' })
      .toArray()
    const rentals = loans.map((l) => {
      const { id, item, qty, party, fund } = l
      return {
        id,
        item,
        qty,
        party,
        fund,
        awaiting: waiting.has(id),
        outstanding: rentalBill(l, payments).outstanding,
      }
    })
    const text = (await content.findOne({ _id: 'guide' }))?.text
    res.json({
      rentals,
      profile: { fullName: req.user.fullName || '', phone: req.user.fullName ? req.user._id : '' },
      houses: await houses.find(filter, { projection: { owner: 1, label: 1, active: 1, ...(admin && !req.user.delegated ? { linked: 1 } : {}) } }).toArray(),
      ...(admin
        ? {
            members: await db
              .collection('users')
              .find({ role: 'viewer', active: true }, { projection: { _id: 1, fullName: 1 } })
              .sort({ registeredAt: -1 })
              .toArray(),
          }
        : {}),
      bills: (await balances(db, bills)).map(({ lock, until, ...safe }) => ({
        ...safe,
        awaiting: waiting.has(safe._id),
      })),
      text: { ...initial, ...text },
      mine: (
        await entries
          .find({
            type: 'income',
            status: 'posted',
            $or: [
              { payer: req.user._id },
              ...(admin
                ? []
                : [
                    { dueId: { $in: bills.map((b) => b._id) } },
                    { rentalId: { $in: loans.map((l) => l.id) } },
                  ]),
            ],
          })
          .sort({ when: -1 })
          .toArray()
      ).map(verification),
    })
  })
  app.post('/api/community', requireAdmin, async (req, res) => {
    const b = req.body
    if (b.action === 'content') {
      const text = Object.fromEntries(Object.keys(initial).map((k) => [k, clean(b[k], 500)]))
      await content.updateOne({ _id: 'guide' }, { $set: { text } }, { upsert: true })
    } else if (b.action === 'house') {
      const owner = clean(b.owner, 40, true).toLowerCase(),
        label = clean(b.label, 60, true)
      if (owner.startsWith('~')) {
        check(!req.user.delegated, 'Only the administrator can update village homes.', 403)
        const saved = await houses.updateOne(
          { owner, villageId: { $exists: true } },
          { $set: { active: b.active !== false } }
        )
        check(saved.matchedCount, 'House not found.')
        return res.json({ ok: true })
      }
      check(
        await db.collection('users').findOne({ _id: owner, role: 'viewer', active: true }),
        'Create or activate this viewer in Settings first.'
      )
      check(
        !(await houses.findOne({ linked: owner })),
        'Member already linked through Village management.',
        409
      )
      const labelKey = label.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
      if (b.active !== false) {
        const existing = await houses.findOne({
          _id: { $ne: owner },
          active: true,
          $or: [
            { labelKey },
            { label: { $regex: '^' + labelKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', $options: 'i' } },
          ],
        })
        check(!existing, 'House label already linked. Include a distinct house number.', 409)
      }
      await houses.updateOne(
        { _id: owner },
        { $set: { owner, label, labelKey, active: b.active !== false } },
        { upsert: true }
      )
    } else if (b.action === 'bill') {
      const month = clean(b.month, 7, true),
        amount = amountPaise(b.amount),
        fund = b.fund
      check(/^20\d\d-(0[1-9]|1[012])$/.test(month) && ['masjid', 'madrasa'].includes(fund))
      const list = await houses
        .find({ active: true, ...(b.owner ? { owner: clean(b.owner, 40, true) } : {}) })
        .toArray()
      check(list.length, 'Add an active household first.')
      let created = 0,
        updated = 0
      for (const { owner, label } of list) {
        if (
          await db
            .collection('registers')
            .findOne({ kind: 'families', owner, fund, billing: 'Exempt', deleted: false })
        )
          continue
        const _id = [owner, fund, month].join(':')
        const r = await dues.updateOne(
          { _id },
          { $setOnInsert: { owner, label, amount, fund, month } },
          { upsert: true }
        )
        created += r.upsertedCount
        if (!r.upsertedCount && b.owner && !(await entries.findOne({ dueId: _id }))) {
          updated += (
            await dues.updateOne(
              { _id, lock: { $exists: false }, attempted: { $ne: true } },
              { $set: { amount } }
            )
          ).modifiedCount
        }
      }
      return res.json({
        message:
          created + ' issued · ' + updated + ' updated · ' + (list.length - created - updated) + ' unchanged',
      })
    } else {
      check(b.action === 'collect')
      const input = parseEntry({
        ...b,
        type: 'income',
        purpose: 'House contribution',
        when: localTime(),
        anonymous: true,
      })
      const key = b.requestId ? 'house:' + clean(b.requestId, 36, true) : null
      if (key) {
        check(/^house:[a-f0-9-]{36}$/i.test(key))
        const prior = await entries.findOne({ key })
        if (prior) {
          check(
            prior.by === req.user._id &&
              prior.dueId === b.id &&
              prior.status === 'posted' &&
              ['paise', 'party', 'phone', 'fund', 'mode', 'ref', 'consent'].every(
                (k) => prior[k] === input[k]
              ),
            'Payment changed. Refresh and review the ledger.',
            409
          )
          return res.json({ entry: entryView(prior) })
        }
      }
      check(
        typeof b.id === 'string' &&
          !(await db.collection('confirmations').findOne({ dueId: b.id, slot: { $exists: true } })),
        'Review the pending payment first.',
        409
      )
      const link = await reserve(db, b.id, req.user, input)
      try {
        const { doc } = await postEntry(
          db,
          input,
          key || 'house:' + link.dueLock,
          req.user._id,
          identity(await settings(db)),
          { ...link, test: false }
        )
        return res.json({ entry: entryView(doc) })
      } finally {
        await release(db, link)
      }
    }
    res.json({ ok: true })
  })
  app.get('/api/copy/:id/pdf', async (req, res) => {
    await limit(db, 'copy', req.ip, 40)
    const id = req.params.id
    check(/^M[SD][RV]-\d{4}-[A-F0-9]{20}$/.test(id))
    const e = await entries.findOne({ id })
    check(e, 'Receipt unavailable.', 404)
    res
      .attachment(id + '.pdf')
      .type('application/pdf')
      .send(await brandedPDF(req, { ...e, masked: mask(e.phone), ref: '' }, cfg.APP_URL))
  })
}
