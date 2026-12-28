import { campaign } from './registers.js'
import { check, identity, localTime, parseEntry } from '../domain/accounts.js'
import { equal, hmac, random } from '../utils/auth.js'
import { limit } from '../middleware/rateLimit.js'
import { postEntry } from '../db/ledger.js'
import { settings } from '../db/connection.js'
import { reserve, release } from '../routes/community.js'
import { bill } from '../domain/rentals.js'
import { queuePdf } from './whatsapp.js'

export function missingRazorFields(c) {
  return [
    ...(/^rzp_(live|test)_[a-zA-Z0-9]+$/.test(c.RAZORPAY_KEY_ID || '') ? [] : ['RAZORPAY_KEY_ID']),
    ...['RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'].filter((k) => !c[k]?.trim()),
  ]
}
export const razorReady = (c) => missingRazorFields(c).length === 0
export const testMode = (c) => c.RAZORPAY_KEY_ID?.startsWith('rzp_test_') || false
const validId = (s, prefix) =>
  typeof s === 'string' && new RegExp('^' + prefix + '_[A-Za-z0-9]{4,60}$').test(s)
const receiptFields = ({ id, org, fund, type, party, when, mode, ref, purpose, paise, status, test }) => ({
  id,
  org,
  fund,
  type,
  party,
  when,
  mode,
  ref,
  purpose,
  paise,
  status,
  test,
})
export function payments(db, cfg, fetcher = fetch) {
  const orders = db.collection('orders')
  const entries = db.collection('entries')
  const enabled = razorReady(cfg)
  const test = testMode(cfg)
  if (enabled && test && !db.databaseName.endsWith('_test'))
    throw Error('Test keys require a separate database ending in _test.')
  if (enabled && !test && db.databaseName.endsWith('_test'))
    throw Error('Remove live keys from test databases.')
  const requireRazor = () => check(enabled, 'Online donations are unavailable.', 503)
  async function remote(path, body) {
    requireRazor()
    const auth = Buffer.from(cfg.RAZORPAY_KEY_ID + ':' + cfg.RAZORPAY_KEY_SECRET).toString('base64')
    let res
    try {
      res = await fetcher('https://api.razorpay.com/v1/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10000),
      })
    } catch {
      check(false, 'Payment service unavailable. Check payment status before retrying.', 502)
    }
    check(res.ok, 'Could not confirm the payment with Razorpay.', 502)
    return res.json()
  }
  async function record(order, p) {
    check(
      order &&
        validId(p?.id, 'pay') &&
        p.order_id === order._id &&
        p.amount === order.input.paise &&
        p.currency === 'INR',
      'Payment does not match this order.',
      409
    )
    check(
      ['captured', 'refunded'].includes(p.status) && p.captured === true,
      'Awaiting capture. Do not pay again. Contact the committee with the payment ID.',
      409
    )
    const when = localTime(p.created_at ? Number(p.created_at) * 1000 : Date.now())
    const result = await postEntry(
      db,
      { ...order.input, when, ref: p.id },
      'order:' + order._id,
      'Razorpay',
      order.org,
      { orderId: order._id, paymentId: p.id, test, ...order.rental, ...order.house, payer: order.payer }
    )
    await release(db, order.house)
    if (order.rental)
      await db
        .collection('inventory')
        .updateOne(
          { _id: order.rental.itemId, 'loans.hold.key': order.hold },
          { $unset: { 'loans.$.hold': '' }, $inc: { version: 1 } }
        )
    await orders.updateOne({ _id: order._id }, { $set: { paymentId: p.id }, $unset: { expireAt: '' } })
    if (result.fresh) queuePdf(db, result.doc, cfg, fetcher)
    return result.doc
  }
  async function create(req, res) {
    requireRazor()
    await limit(db, 'order', req.ip, 15)
    const s = await settings(db)
    check(s.takeDonations, 'Online donations are paused.', 403)
    const input = parseEntry(req.body, true)
    if (req.body.campaign) {
      check(!req.body.dueId && !req.body.rentalId)
      Object.assign(input, await campaign(db, req.body.campaign, input.fund))
      check(
        (await db.collection('registers').findOne({ _id: input.campaign })).end >= localTime().slice(0, 10),
        'Campaign closed.'
      )
    }
    const rid = req.body.rentalId
    let house
    if (req.body.dueId !== undefined) {
      check(rid === undefined)
      check(
        typeof req.body.dueId === 'string' &&
          !(await db.collection('confirmations').findOne({ dueId: req.body.dueId, slot: { $exists: true } })),
        'A payment is awaiting review. Do not pay again.',
        409
      )
      house = await reserve(db, req.body.dueId, req.user, input)
      await db.collection('dues').updateOne({ _id: house.dueId }, { $set: { attempted: true } })
    }
    let rental, hold
    if (rid !== undefined) {
      check(typeof rid === 'string' && /^[a-f0-9-]{36}$/i.test(rid))
      const c = db.collection('inventory')
      const it = await c.findOne({ fund: input.fund, 'loans.id': rid })
      const loan = it?.loans.find((l) => l.id === rid)
      check(loan && !loan.cancelled && !it.pending, 'Rental unavailable.', 409)
      check(
        req.user.role === 'admin' || loan.member === req.user._id,
        'This rental is not linked to your account.',
        403
      )
      check(
        !(await db.collection('confirmations').findOne({ rentalId: rid, slot: { $exists: true } })),
        'A payment is awaiting review. Do not pay again.',
        409
      )
      const rows = await entries.find({ rentalId: rid }).toArray()
      check(input.paise <= bill(loan, rows).outstanding, 'Payment exceeds outstanding rent.', 409)
      hold = random(16)
      const lock = await c.updateOne(
        {
          _id: it._id,
          version: it.version,
          loans: {
            $elemMatch: {
              id: rid,
              $or: [{ hold: { $exists: false } }, { 'hold.until': { $lt: new Date() } }],
            },
          },
        },
        {
          $set: { 'loans.$.hold': { key: hold, until: new Date(Date.now() + 300000) } },
          $inc: { version: 1 },
        }
      )
      check(
        lock.modifiedCount,
        'Checkout already in progress. Wait five minutes and recheck your balance.',
        409
      )
      rental = { itemId: it._id, rentalId: rid }
      input.purpose = 'Rent • ' + loan.item + ' × ' + loan.qty
    }
    let o
    try {
      o = await remote('orders', { amount: input.paise, currency: 'INR', receipt: 'rc_' + random(14) })
    } catch (error) {
      await release(db, house)
      if (rental)
        await db
          .collection('inventory')
          .updateOne(
            { _id: rental.itemId, 'loans.hold.key': hold },
            { $unset: { 'loans.$.hold': '' }, $inc: { version: 1 } }
          )
      throw error
    }
    check(
      validId(o?.id, 'order') && o.amount === input.paise && o.currency === 'INR',
      'Invalid payment order.',
      502
    )
    const token = random()
    await orders.insertOne({
      _id: o.id,
      input,
      payer: req.user._id,
      house,
      ...(rental ? { rental, hold } : {}),
      token,
      org: identity(s),
      createdAt: new Date(),
      expireAt: new Date(Date.now() + 30 * 86400000),
    })
    res.json({ orderId: o.id, amount: o.amount, keyId: cfg.RAZORPAY_KEY_ID, token })
  }
  async function verify(req, res) {
    requireRazor()
    await limit(db, 'verify', req.ip, 40)
    const { razorpay_order_id: id, razorpay_payment_id: payment, razorpay_signature: sig, token } = req.body
    check(validId(id, 'order') && validId(payment, 'pay'), 'Invalid payment reference.')
    const o = await orders.findOne({ _id: id })
    check(
      o && equal(o.token, token) && equal(hmac(cfg.RAZORPAY_KEY_SECRET, o._id + '|' + payment), sig),
      'Could not authenticate payment.',
      403
    )
    const p = await remote('payments/' + payment)
    check(p.id === payment, 'Unexpected payment reference.', 409)
    const doc = await record(o, p)
    res.json(receiptFields(doc))
  }
  async function refund(r, timestamp) {
    check(
      validId(r?.id, 'rfnd') &&
        validId(r.payment_id, 'pay') &&
        r.status === 'processed' &&
        r.currency === 'INR' &&
        Number.isSafeInteger(r.amount) &&
        r.amount > 0
    )
    let original = await entries.findOne({ paymentId: r.payment_id })
    if (!original) {
      const payment = await remote('payments/' + r.payment_id)
      check(payment.id === r.payment_id && validId(payment.order_id, 'order'))
      const order = await orders.findOne({ _id: payment.order_id })
      if (!order) return
      original = await record(order, payment)
    }
    check(r.amount <= original.paise)
    await postEntry(
      db,
      {
        fund: original.fund,
        type: 'expense',
        party: original.party,
        anonymous: !!original.anonymous,
        phone: '',
        consent: false,
        mode: 'Razorpay',
        ref: r.id,
        purpose: 'Refund for ' + original.id,
        when: localTime((r.created_at || timestamp) * 1000 || Date.now()),
        paise: r.amount,
        note: 'Processed refund',
      },
      'refund:' + r.id,
      'Razorpay',
      original.org,
      {
        originalId: original.id,
        ...(original.campaign ? { campaign: original.campaign } : {}),
        ...(original.dueId ? { dueId: original.dueId } : {}),
        test,
        ...(original.rentalId ? { rentalId: original.rentalId, itemId: original.itemId } : {}),
      }
    )
  }
  async function sync(order) {
    check(validId(order._id, 'order'))
    const list = await remote('orders/' + order._id + '/payments')
    check(Array.isArray(list.items), 'Unexpected payment response.', 502)
    const captured = list.items.filter(
      (x) => x.captured === true && ['captured', 'refunded'].includes(x.status)
    )
    check(captured.length <= 1, 'Multiple captures need manual review.', 409)
    const p = captured[0]
    const existing = await entries.findOne({ orderId: order._id })
    check(!existing || p?.id === existing.paymentId, 'Receipt and provider disagree.', 409)
    let state = list.items.length && list.items.every((x) => x.status === 'failed') ? 'Failed' : 'Pending'
    if (p) {
      const doc = await record(order, p)
      state = 'Paid'
      if (p.amount_refunded > 0 || p.status === 'refunded') {
        const refunds = await remote('payments/' + p.id + '/refunds?count=100')
        check(Array.isArray(refunds.items), 'Unexpected refund response.', 502)
        for (const r of refunds.items) {
          check(r.payment_id === p.id)
          if (r.status === 'processed') await refund(r)
        }
        const paidBack = (await entries.find({ originalId: doc.id, status: 'posted' }).toArray()).reduce(
          (n, e) => n + e.paise,
          0
        )
        check(paidBack === p.amount_refunded && paidBack <= doc.paise, 'Refund totals need review.', 409)
        state = paidBack === doc.paise ? 'Refunded' : 'Partially refunded'
      }
    }
    await orders.updateOne(
      { _id: order._id },
      { $set: { state, checkedAt: new Date() }, $unset: { needsReview: '' } }
    )
  }
  async function reconcile() {
    if (!enabled) return
    const now = Date.now()
    const cursor = orders
      .find({
        createdAt: { $gte: new Date(now - 30 * 86400000) },
        $or: [
          { checkedAt: { $exists: false } },
          { checkedAt: { $lte: new Date(now - 86400000) } },
          { needsReview: true },
        ],
      })
      .sort({ checkedAt: 1 })
      .limit(100)
    for await (const order of cursor) {
      try {
        await sync(order)
      } catch {
        await orders.updateOne({ _id: order._id }, { $set: { needsReview: true, checkedAt: new Date() } })
      }
    }
  }
  async function history(req, res) {
    const mine = { payer: req.user._id }
    const rows = await orders.find(mine).sort({ createdAt: -1 }).limit(30).toArray()
    if (enabled && req.method === 'POST') {
      await limit(db, 'sync', req.user._id, 15)
      for (const o of rows.filter((x) => !x.paymentId && Date.now() - x.createdAt < 86400000).slice(0, 3)) {
        try {
          await sync(o)
        } catch {
          await orders.updateOne({ _id: o._id }, { $set: { needsReview: true } })
        }
      }
    }
    const current =
      req.method === 'GET' ? rows : await orders.find(mine).sort({ createdAt: -1 }).limit(30).toArray()
    if (!current.length) return res.json([])
    const receipts = await entries
      .find({ orderId: { $in: current.map((o) => o._id) }, payer: req.user._id })
      .toArray()
    const refunds = await entries
      .find({ originalId: { $in: receipts.map((r) => r.id) }, status: 'posted' })
      .toArray()
    res.json(
      current.map((o) => {
        const r = receipts.find((x) => x.orderId === o._id)
        const returned = r ? refunds.filter((x) => x.originalId === r.id).reduce((n, x) => n + x.paise, 0) : 0
        const state = r
          ? returned >= r.paise
            ? 'Refunded'
            : returned
              ? 'Partially refunded'
              : 'Paid'
          : o.state === 'Failed'
            ? 'Failed'
            : 'Pending'
        return {
          order: o._id,
          amount: o.input.paise,
          created: o.createdAt,
          fund: o.input.fund,
          state,
          receipt: r?.id,
          returned,
          review: o.needsReview || false,
        }
      })
    )
  }
  async function webhook(req, res) {
    requireRazor()
    check(
      Buffer.isBuffer(req.body) &&
        equal(hmac(cfg.RAZORPAY_WEBHOOK_SECRET, req.body), req.get('x-razorpay-signature')),
      'Invalid webhook signature.',
      403
    )
    const event = JSON.parse(req.body.toString('utf8'))
    const p = event.payload?.payment?.entity
    if (['payment.captured', 'order.paid'].includes(event.event) && validId(p?.order_id, 'order')) {
      const order = await orders.findOne({ _id: p.order_id })
      if (order) await record(order, p)
    }
    if (event.event === 'refund.processed') {
      const r = event.payload?.refund?.entity
      await refund(r, event.created_at)
    }
    if (event.event === 'payment.failed' && validId(p?.order_id, 'order') && p.status === 'failed') {
      await orders.updateOne(
        { _id: p.order_id, paymentId: { $exists: false }, 'input.paise': p.amount },
        { $set: { state: 'Failed' } }
      )
    }
    if (['payment.failed', 'payment.captured', 'order.paid', 'refund.processed'].includes(event.event)) {
      await db
        .collection('gatewayStatus')
        .updateOne(
          { _id: test ? 'test' : 'live' },
          { $set: { lastHook: new Date(), event: event.event } },
          { upsert: true }
        )
    }
    res.sendStatus(204)
  }
  async function receipt(req, res, next) {
    const { id, token } = req.body
    check(validId(id, 'order'))
    const o = await orders.findOne({ _id: id })
    check(o && equal(o.token, token), 'Invalid receipt request.', 403)
    check(Date.now() - o.createdAt.getTime() < 86400000, 'Please ask the committee for a copy.', 403)
    req.receipt = await entries.findOne({ orderId: id })
    next()
  }
  async function status(req, res) {
    const hook = await db.collection('gatewayStatus').findOne({ _id: test ? 'test' : 'live' })
    const endpoint = cfg.RENDER_EXTERNAL_URL || cfg.APP_URL
    res.json({
      enabled,
      test,
      lastHook: hook?.lastHook,
      event: hook?.event,
      url: new URL('/api/payments/webhook', endpoint || 'http://localhost:5000').href,
    })
  }
  async function probe(req, res) {
    await limit(db, 'gateway-probe', req.user._id, 5)
    const result = await remote('orders?count=1')
    check(Array.isArray(result?.items), 'Unable to verify the API keys.', 502)
    res.json({ ok: true, test })
  }
  return { create, verify, webhook, receipt, reconcile, history, status, probe }
}
