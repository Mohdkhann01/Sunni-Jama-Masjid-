import { randomUUID } from 'node:crypto'
import QRCode from 'qrcode'
import { can } from './access.js'
import { balances, reserve, release } from '../routes/community.js'
import { check, clean, parseEntry, amountPaise, localTime, identity } from '../domain/accounts.js'
import { settings } from '../db/connection.js'
import { postEntry } from '../db/ledger.js'
import { assistant } from './assistant.js'
import { limit } from '../middleware/rateLimit.js'

const pools = ['Zakat', 'Sadaqah', 'Khairat']
const causes = ['Medical', 'Marriage', 'Widow', 'Orphan', 'Family relief']
const permit = (ok) => check(ok, 'Permission required.', 403)
const required = (v, n = 90) => clean(v, n, true)
async function accounts(entries) {
  const result = []
  for (const fund of ['masjid', 'madrasa']) {
    const rows = await entries
      .find(
        { fund, status: 'posted', test: { $ne: true }, purpose: { $in: pools } },
        { projection: { id: 1, purpose: 1, type: 1, paise: 1 } }
      )
      .toArray()
    const ids = rows.filter((x) => x.type === 'income').map((x) => x.id)
    const refunds = await entries
      .find({
        fund,
        status: 'posted',
        type: 'expense',
        $or: [{ originalId: { $in: ids } }, { manualRefund: { $in: ids } }],
      })
      .toArray()
    for (const pool of pools) {
      const list = rows.filter((x) => x.purpose === pool)
      const income = list.filter((x) => x.type === 'income').reduce((a, x) => a + x.paise, 0)
      const spent = list.filter((x) => x.type === 'expense').reduce((a, x) => a + x.paise, 0)
      const refunded = refunds
        .filter((x) => list.some((i) => i.id === (x.originalId || x.manualRefund)))
        .reduce((a, x) => a + x.paise, 0)
      result.push({ fund, pool, income, spent, refunded, available: income - spent - refunded })
    }
  }
  return result
}
export function outreach(app, db) {
  assistant(app, db)
  const entries = db.collection('entries'),
    houses = db.collection('houses'),
    users = db.collection('users'),
    dues = db.collection('dues'),
    aid = db.collection('aid')
  app.get('/api/aid', async (req, res) => {
    const u = req.user,
      staff = can(u, 'welfare')
    const cases = await aid
      .find(staff ? {} : { owner: u._id })
      .sort({ created: -1 })
      .toArray()
    const registry = staff
      ? await db
          .collection('registers')
          .find(
            { kind: 'beneficiaries', deleted: false, status: 'Eligible' },
            { projection: { name: 1, contact: 1, familyCode: 1 } }
          )
          .toArray()
      : []
    res.json({
      canPay: u.role === 'admin',
      staff,
      pools,
      causes,
      cases,
      registry,
      accounts: staff ? await accounts(entries) : [],
    })
  })
  app.post('/api/aid', async (req, res) => {
    const u = req.user,
      b = req.body,
      staff = can(u, 'welfare'),
      now = new Date()
    if (b.action === 'apply') {
      await limit(db, 'aid', u._id, 20)
      check(causes.includes(b.cause) && pools.includes(b.pool) && ['masjid', 'madrasa'].includes(b.fund))
      const id = randomUUID()
      const family =
        staff && b.family
          ? await db
              .collection('registers')
              .findOne({ _id: required(b.family), kind: 'beneficiaries', deleted: false, status: 'Eligible' })
          : null
      check(!b.family || family, 'Check the family selection.')
      await aid.insertOne({
        _id: id,
        familyCode: family?.familyCode || '',
        owner: u._id,
        created: now,
        state: 'Pending',
        name: family?.name || required(b.name, 75),
        contact: family?.contact || required(b.contact, 80),
        details: required(b.details, 500),
        cause: b.cause,
        pool: b.pool,
        fund: b.fund,
        paise: amountPaise(b.amount),
      })
      return res.json({ id })
    }
    permit(staff)
    const id = required(b.id),
      row = await aid.findOne({ _id: id })
    check(row, 'Case unavailable.', 404)
    if (['approve', 'reject'].includes(b.action)) {
      const result = await aid.updateOne(
        { _id: id, state: 'Pending' },
        {
          $set: {
            state: b.action === 'approve' ? 'Approved' : 'Rejected',
            reviewer: u._id,
            reviewed: now,
            decision: required(b.decision, 250),
          },
        }
      )
      check(result.modifiedCount, 'Already reviewed.', 409)
      return res.json({ ok: true })
    }
    permit(u.role === 'admin')
    check(b.action === 'pay' && row.state === 'Approved', 'Approve the request first.', 409)
    const locks = db.collection('aidLocks'),
      key = row.fund + row.pool,
      token = randomUUID()
    try {
      await locks.updateOne(
        { _id: key, until: { $lt: now } },
        { $set: { token, until: new Date(Date.now() + 120000) } },
        { upsert: true }
      )
    } catch (e) {
      if (e.code !== 11000) throw e
      check(false, 'Another payout in progress.', 409)
    }
    try {
      const existing = await entries.findOne({ key: 'aid:' + id })
      let doc = existing
      if (!existing) {
        const a = (await accounts(entries)).find((x) => x.fund === row.fund && x.pool === row.pool)
        check(a.available >= row.paise, 'Insufficient balance for this fund.', 409)
        const input = parseEntry({
          type: 'expense',
          fund: row.fund,
          purpose: row.pool,
          amount: (row.paise / 100).toFixed(2),
          party: 'Confidential assistance',
          anonymous: true,
          mode: b.mode,
          ref: b.ref,
          when: localTime(),
        })
        doc = (
          await postEntry(db, input, 'aid:' + id, u._id, identity(await settings(db)), { aidPayment: true })
        ).doc
      }
      await aid.updateOne(
        { _id: id, state: 'Approved' },
        { $set: { state: 'Distributed', paid: doc.when, by: doc.by, receipt: doc.id } }
      )
      res.json({ receipt: doc.id })
    } finally {
      await locks.deleteOne({ _id: key, token })
    }
  })
  app.get('/api/field', async (req, res) => {
    const u = req.user,
      manager = can(u, 'handover'),
      admin = u.role === 'admin',
      collect = can(u, 'collect')
    permit(collect || manager)
    const list = collect
      ? await houses.find({ active: true, ...(admin ? {} : { collector: u._id }) }).toArray()
      : []
    const collectors = admin
      ? await users.find({ active: true, rights: 'collect' }, { projection: { fullName: 1 } }).toArray()
      : []
    const assigned = await dues
      .find({ owner: { $in: list.map((h) => h.owner) } })
      .sort({ month: 1 })
      .toArray()
    const pending = new Set(
      await db
        .collection('confirmations')
        .distinct('dueId', { dueId: { $in: assigned.map((x) => x._id) }, slot: { $exists: true } })
    )
    const bills = (await balances(db, assigned)).map(({ _id: id, owner, month, fund, outstanding }) => ({
      id,
      owner,
      month,
      fund,
      outstanding,
      awaiting: pending.has(id),
    }))
    const cash = await entries
      .find(
        { fieldCash: true, status: 'posted', ...(manager ? {} : { by: u._id }) },
        { projection: { id: 1, by: 1, paise: 1, when: 1, fund: 1, custody: 1, receivedBy: 1, receivedAt: 1 } }
      )
      .sort({ when: -1 })
      .toArray()
    res.json({
      admin,
      manager,
      allowCash: admin || (collect && u.allowCash === true),
      collect,
      collectors,
      bills,
      cash,
      today: localTime().slice(0, 10),
      houses: list.map(({ owner, label, collector, qr }) => ({ owner, label, collector, qr })),
    })
  })
  app.post('/api/field', async (req, res) => {
    const u = req.user,
      b = req.body,
      admin = u.role === 'admin',
      manager = can(u, 'handover')
    if (b.action === 'assign') {
      permit(admin)
      const collector = clean(b.collector, 40)
      if (collector)
        check(
          await users.findOne({ _id: collector, active: true, rights: 'collect' }),
          'Choose an active collector.'
        )
      const owner = required(b.owner, 40)
      const h = await houses.findOne({ _id: owner, active: true })
      check(h, 'House unavailable.')
      await houses.updateOne({ _id: owner }, { $set: { collector, qr: h.qr || randomUUID() } })
      return res.json({ ok: true })
    }
    if (b.action === 'qr') {
      permit(admin)
      const h = await houses.findOne({ _id: required(b.owner, 40), active: true })
      check(h?.qr, 'Save the assignment first.')
      return res.json({ image: await QRCode.toDataURL('SJM:' + h.qr, { width: 320 }) })
    }
    if (['submit', 'accept', 'return'].includes(b.action)) {
      const submit = b.action === 'submit'
      permit(submit ? can(u, 'collect') : manager)
      const accepted = b.action === 'accept'
      const r = await entries.updateOne(
        {
          id: required(b.id),
          status: 'posted',
          fieldCash: true,
          custody: submit ? 'Held' : 'Submitted',
          by: submit ? u._id : { $ne: u._id },
        },
        {
          $set: {
            custody: submit ? 'Submitted' : accepted ? 'Received' : 'Held',
            ...(accepted ? { receivedBy: u._id, receivedAt: localTime() } : {}),
            changedAt: new Date(),
          },
        }
      )
      check(r.modifiedCount, 'Check status. A different person must confirm.', 409)
      return res.json({ ok: true })
    }
    permit((admin || (can(u, 'collect') && u.allowCash === true)) && b.action === 'cash')
    const request = required(b.requestId, 36)
    check(/^[a-f0-9-]{36}$/i.test(request))
    const id = required(b.id, 99),
      key = 'field:' + u._id + ':' + request
    const prior = await entries.findOne({ key })
    if (prior) {
      check(prior.dueId === id && prior.paise === amountPaise(b.amount), 'Request already used.', 409)
      return res.json({ receipt: prior.id })
    }
    const d = await dues.findOne({ _id: id })
    permit(
      d && (await houses.findOne({ _id: d.owner, active: true, ...(admin ? {} : { collector: u._id }) }))
    )
    check(
      !(await db.collection('confirmations').findOne({ dueId: id, slot: { $exists: true } })),
      'Manual approval pending.',
      409
    )
    const input = parseEntry({
      fund: d.fund,
      amount: b.amount,
      party: b.party,
      phone: b.phone,
      type: 'income',
      mode: 'Cash',
      purpose: 'House contribution',
      anonymous: true,
      when: localTime(),
    })
    const link = await reserve(db, id, { _id: d.owner }, input)
    try {
      const { doc } = await postEntry(db, input, key, u._id, identity(await settings(db)), {
        ...link,
        fieldCash: true,
        custody: 'Held',
        payer: d.owner,
      })
      res.json({ receipt: doc.id })
    } finally {
      await release(db, link)
    }
  })
}
