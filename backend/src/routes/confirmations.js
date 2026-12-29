import QRCode from 'qrcode'
import { campaign } from '../services/registers.js'
import { parseEntry } from '../domain/accounts.js'
import { limit } from '../middleware/rateLimit.js'
import { randomUUID } from 'node:crypto'
import { check, clean, localTime, identity } from '../domain/accounts.js'
import { bill } from '../domain/rentals.js'
import { settings } from '../db/connection.js'
import { postEntry, entryView } from '../db/ledger.js'
import { requireAdmin } from '../middleware/security.js'
import { reserve, release } from './community.js'

export function confirmations(app, db) {
  const requests = db.collection('confirmations'),
    entries = db.collection('entries'),
    inventory = db.collection('inventory')
  async function target(r, lock = false) {
    const { payer, dueId, rentalId, input } = r
    const { fund, paise } = input
    if (dueId) {
      const linked = await db.collection('houses').findOne({ linked: payer, active: true })
      const d = await db
        .collection('dues')
        .findOne({ _id: dueId, owner: { $in: [payer, ...(linked ? [linked.owner] : [])] }, fund })
      check(d, 'Household bill unavailable.', 403)
      check(
        !d.until || d.until < new Date(),
        'A checkout is already in progress. Check payment status before retrying.',
        409
      )
      const rows = await entries.find({ dueId, status: 'posted' }).toArray()
      const paid = rows.reduce((n, e) => n + (e.type === 'income' ? e.paise : -e.paise), 0)
      check(paise <= d.amount - paid, 'Check the remaining house balance.', 409)
      input.purpose = 'House contribution • ' + d.month
      r.label = d.label + ' · ' + d.month
      if (lock) {
        const link = await reserve(db, dueId, { _id: d.owner, role: 'viewer' }, input)
        return { link, unlock: () => release(db, link) }
      }
    } else if (rentalId) {
      const item = await inventory.findOne({ fund, 'loans.id': rentalId })
      const l = item?.loans.find((x) => x.id === rentalId)
      check(
        l && !l.cancelled && l.member === payer && !item.pending,
        'Rental unavailable for this account.',
        403
      )
      check(
        !l.hold || l.hold.until < new Date(),
        'Rental checkout in progress. Check payment status first.',
        409
      )
      const rows = await entries.find({ rentalId, status: 'posted' }).toArray()
      check(paise <= bill(l, rows).outstanding, 'Check the remaining rent.', 409)
      r.label = l.item + ' × ' + l.qty + ' · ' + l.start
      input.purpose = 'Rent • ' + l.item + ' × ' + l.qty
      if (lock) {
        const key = randomUUID()
        const result = await inventory.updateOne(
          {
            _id: item._id,
            version: item.version,
            pending: { $exists: false },
            loans: {
              $elemMatch: {
                id: rentalId,
                $or: [{ hold: { $exists: false } }, { 'hold.until': { $lt: new Date() } }],
              },
            },
          },
          { $set: { 'loans.$.hold': { key, until: new Date(Date.now() + 300000) } }, $inc: { version: 1 } }
        )
        check(
          result.modifiedCount,
          'Rental changed or checkout in progress. Refresh and check the balance.',
          409
        )
        return {
          link: { rentalId, itemId: item._id },
          unlock: () =>
            inventory.updateOne({ _id: item._id, 'loans.hold.key': key }, { $unset: { 'loans.$.hold': '' } }),
        }
      }
    } else r.label = input.purpose
    return { link: {}, unlock: async () => {} }
  }
  app.get('/api/confirmations', async (req, res) => {
    const admin = req.user.role === 'admin'
    const query = admin ? { state: { $in: ['pending', 'processing'] } } : { payer: req.user._id }
    const list = await requests.find(query).sort({ created: -1 }).toArray()
    res.json(
      list.map((r) => ({
        id: r._id,
        state: r.state,
        kind: r.kind,
        label: r.label,
        created: r.created,
        receipt: r.receipt,
        reason: r.reason,
        fund: r.input.fund,
        amount: r.input.paise,
        mode: r.input.mode,
        ...(admin
          ? {
              receiver: r.receiver,
              proof: !!r.proof,
              party: r.input.party,
              phone: r.input.phone,
              ref: r.input.ref,
              payer: r.payer,
            }
          : {}),
      }))
    )
  })
  app.get('/api/proof/:id', requireAdmin, async (req, res) => {
    const r = await requests.findOne({ _id: req.params.id })
    check(r?.proof, 'Proof unavailable', 404)
    res
      .type(r.proof.startsWith('data:image/png') ? 'png' : 'jpg')
      .send(Buffer.from(r.proof.split(',')[1], 'base64'))
  })
  app.post('/api/upi/status', async (req, res) => {
    await limit(db, 'upi-status', req.ip, 100)
    const row = await requests.findOne({ tracking: clean(req.body.token, 64, true) })
    check(row, 'Tracking link unavailable.', 404)
    res.json({
      state: row.state,
      receipt: row.receipt,
      amount: row.input.paise,
      fund: row.input.fund,
      reason: row.reason,
    })
  })
  app.post(['/api/upi/quote', '/api/upi/submit'], async (req, res) => {
    const submit = req.path.endsWith('/submit')
    await limit(db, submit ? 'upi-submit' : 'upi-quote', req.ip, submit ? 20 : 60)
    const b = req.body,
      s = await settings(db)
    const input = parseEntry(b, true)
    const receiver = s[input.fund + 'Upi']
    check(s.takeDonations && receiver, 'Direct UPI is unavailable for this fund. Contact the committee.', 403)
    check(input.purpose !== 'Shop Rent', 'Open Pay rent to pay your rent.')
    const dueId = clean(b.dueId, 100),
      rentalId = clean(b.rentalId, 100)
    check(!(dueId && rentalId))
    if (dueId || rentalId) check(req.user, 'Log in to select a bill.', 401)
    if (b.campaign) {
      check(!dueId && !rentalId)
      Object.assign(input, await campaign(db, b.campaign, input.fund))
      check(
        (await db.collection('registers').findOne({ _id: input.campaign }))?.end >= localTime().slice(0, 10),
        'Campaign closed.'
      )
    }
    input.mode = 'UPI'
    const row = {
      _id: randomUUID(),
      payer: req.user?._id || null,
      input,
      receiver,
      created: new Date(),
      state: 'pending',
      kind: dueId ? 'due' : rentalId ? 'rent' : 'donation',
      tracking: randomUUID(),
    }
    if (dueId || rentalId) {
      if (dueId) row.dueId = dueId
      else row.rentalId = rentalId
      row.slot = (dueId ? 'due:' : 'rent:') + (dueId || rentalId)
      check(
        !(await requests.findOne({ slot: row.slot })),
        'Already awaiting verification. Do not pay again.',
        409
      )
    }
    await target(row)
    if (!submit) {
      const payee = s[input.fund]
      const link =
        'upi://pay?' +
        new URLSearchParams({
          pa: receiver,
          pn: payee,
          am: (input.paise / 100).toFixed(2),
          cu: 'INR',
          tn: input.fund + ' ' + row.kind,
        })
          .toString()
          .replaceAll('+', '%20')
      return res.json({
        receiver,
        payee,
        link,
        qr: await QRCode.toDataURL(link, { width: 300 }),
        amount: input.paise,
      })
    }
    check(b.receiver === receiver, 'UPI ID changed. Contact the committee before paying again.', 409)
    input.ref = clean(b.utr, 12, true)
    check(/^\d{12}$/.test(input.ref), 'Enter the 12-digit UPI reference number.')
    row.reference = input.ref
    check(
      !(await entries.findOne({ transferRef: input.ref, status: 'posted' })),
      'Reference already recorded. Do not pay again.',
      409
    )
    check(
      !Object.hasOwn(b, 'proof') && !Object.hasOwn(b, 'screenshot'),
      'Submit only the UPI reference. File uploads are disabled.'
    )
    try {
      await requests.insertOne(row)
    } catch (e) {
      check(e.code !== 11000, 'UTR or bill already submitted. Check status before paying again.', 409)
      throw e
    }
    res.json({ token: row.tracking, state: 'pending' })
  })
  // Historical claims remain reviewable. New manual receipts use the admin ledger.
  app.post('/api/confirmations', (req, res) =>
    res.status(403).json({
      error: 'Manual submissions are closed. Use direct UPI or ask the administrator to record a payment.',
    })
  )
  app.post('/api/confirmations/:id', requireAdmin, async (req, res) => {
    const _id = req.params.id,
      by = req.user._id
    const key = 'confirmed:' + _id
    const decision = req.body.decision
    check(['confirm', 'reject'].includes(decision))
    const reason = decision === 'reject' ? clean(req.body.reason, 160, true, 'Reason') : ''
    const claim = randomUUID()
    const r = await requests.findOneAndUpdate(
      { _id, $or: [{ state: 'pending' }, { state: 'processing', until: { $lt: new Date() } }] },
      { $set: { state: 'processing', claim, until: new Date(Date.now() + 300000) } },
      { returnDocument: 'after' }
    )
    check(r, 'Already reviewed or currently being processed.', 409)
    const finish = async (fields) =>
      requests.updateOne(
        { _id, claim },
        {
          $set: { ...fields, by, reviewed: new Date() },
          $unset: {
            claim: '',
            slot: '',
            until: '',
            ...(fields.state === 'rejected' ? { reference: '' } : {}),
          },
        }
      )
    let guard
    try {
      let doc = await entries.findOne({ key })
      if (!doc && decision === 'reject') {
        await finish({ state: 'rejected', reason })
        return res.json({ state: 'rejected' })
      }
      if (!doc) {
        guard = await target(r, true)
        r.input.when = localTime()
        const result = await postEntry(db, r.input, key, by, identity(await settings(db)), {
          ...guard.link,
          payer: r.payer,
          confirmation: _id,
          test: false,
        })
        doc = result.doc
      }
      await finish({ state: 'confirmed', receipt: doc.id })
      res.json({ state: 'confirmed', entry: entryView(doc) })
    } catch (e) {
      await requests.updateOne(
        { _id, claim },
        { $set: { state: 'pending' }, $unset: { claim: '', until: '' } }
      )
      throw e
    } finally {
      await guard?.unlock()
    }
  })
}
