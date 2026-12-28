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
      const d = await db.collection('dues').findOne({ _id: dueId, owner: payer, fund })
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
        const link = await reserve(db, dueId, { _id: payer, role: 'viewer' }, input)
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
          ? { proof: !!r.proof, party: r.input.party, phone: r.input.phone, ref: r.input.ref, payer: r.payer }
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
  // Historical claims remain reviewable. New manual receipts use the admin ledger.
  app.post('/api/confirmations', (req, res) =>
    res
      .status(403)
      .json({
        error: 'Manual submissions are closed. Use Razorpay or ask the administrator to record a payment.',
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
