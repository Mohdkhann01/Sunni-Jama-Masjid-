import { campaign } from '../services/registers.js'
import { check, clean, identity, parseEntry } from '../domain/accounts.js'
import { settings } from '../db/connection.js'
import { entryView, filters, postEntry } from '../db/ledger.js'
import { requireAdmin } from '../middleware/security.js'
import { limit } from '../middleware/rateLimit.js'
import { queuePdf, sendPdf, waEnabled } from '../services/whatsapp.js'
import { brandedPDF } from '../services/receipt.js'

const csvCell = (x) => {
  let value = String(x ?? '')
  if (/^\s*[+@=\-\t\r\n]/.test(value)) value = "'" + value
  return '"' + value.replaceAll('"', '""') + '"'
}
const validId = (s) => typeof s === 'string' && /^M[SD][RV]-\d{4}-[A-F0-9]{20}$/.test(s)

export function ledgerRoutes(app, db, cfg, fetcher) {
  const entries = db.collection('entries')
  app.get('/api/entries', requireAdmin, async (req, res) => {
    const query = filters(req.query),
      page = Number(req.query.page || 1)
    check(Number.isInteger(page) && page > 0 && page <= 100000)
    const sort = ['when', 'party', 'paise', 'purpose', 'mode', 'id'].includes(req.query.sort)
      ? req.query.sort
      : 'when'
    const dir = req.query.dir === 'asc' ? 1 : -1
    const [rows, count] = await Promise.all([
      entries
        .find(query)
        .sort({ [sort]: dir, _id: dir })
        .skip((page - 1) * 15)
        .limit(15)
        .toArray(),
      entries.countDocuments(query),
    ])
    res.json({
      items: rows.map((e) =>
        req.user.delegated ? { ...entryView(e), phone: '', ref: '', note: '', consent: false } : entryView(e)
      ),
      count,
    })
  })
  app.get('/api/export', requireAdmin, async (req, res) => {
    const query = filters(req.query)
    res.type('text/csv').attachment('SJM-ledger.csv')
    const keys = [
      'id',
      'status',
      'when',
      'fund',
      'type',
      'party',
      'phone',
      'amountINR',
      'purpose',
      'mode',
      'ref',
      'note',
      'by',
      'voidReason',
      'voidBy',
      'delivery',
    ]
    res.write('\uFEFF' + keys.join(',') + '\r\n')
    for await (const x of entries.find(query).sort({ when: -1, _id: -1 })) {
      if (res.destroyed) break
      x.amountINR = (x.paise / 100).toFixed(2)
      res.write(keys.map((k) => csvCell(x[k])).join(',') + '\r\n')
    }
    res.end()
  })
  app.post('/api/entries', requireAdmin, async (req, res) => {
    await limit(db, 'entries', req.user._id, 200)
    const input = parseEntry(req.body)
    Object.assign(input, await campaign(db, req.body.campaign, input.fund))
    const member = clean(req.body.member, 40)
    if (member)
      check(
        input.type === 'income' &&
          (await db.collection('users').findOne({ _id: member, role: 'viewer', active: true })),
        'Choose an active member for this income receipt.'
      )
    const key = clean(req.body.requestId, 40, true)
    check(/^[a-z0-9-]{24,40}$/i.test(key), 'Invalid request ID.')
    const { doc, fresh } = await postEntry(
      db,
      input,
      'manual:' + key,
      req.user._id,
      identity(await settings(db)),
      { test: false, ...(member ? { payer: member } : {}) }
    )
    if (fresh) queuePdf(db, doc, cfg, fetcher)
    res.status(fresh ? 201 : 200).json(entryView(doc))
  })
  app.post('/api/entries/:id/void', requireAdmin, async (req, res) => {
    const reason = clean(req.body.reason, 200, true, 'Reason')
    check(validId(req.params.id) && reason.length >= 4, 'Please explain the correction.')
    const original = await entries.findOne({ id: req.params.id })
    if (original) {
      const policy = await db.collection('villageRules').findOne({ _id: original.fund })
      check(
        !policy?.closedBefore || original.when.slice(0, 10) >= policy.closedBefore,
        'Financial year closed.',
        409
      )
    }
    const doc = await entries.findOneAndUpdate(
      {
        id: req.params.id,
        status: 'posted',
        registerId: { $exists: false },
        fieldCash: { $exists: false },
        aidPayment: { $exists: false },
        mode: { $ne: 'Razorpay' },
      },
      { $set: { status: 'void', voidReason: reason, voidBy: req.user._id, voidAt: new Date() } },
      { returnDocument: 'after' }
    )
    check(doc, 'Only a posted manual entry can be voided.', 409)
    res.json(entryView(doc))
  })
  app.post('/api/entries/:id/send', requireAdmin, async (req, res) => {
    await limit(db, 'send', req.user._id, 25)
    check(
      validId(req.params.id) && waEnabled(cfg),
      'Automatic sending is disabled. Use manual WhatsApp sharing.',
      409
    )
    const doc = await entries.findOne({ id: req.params.id, status: 'posted', consent: true })
    check(doc && doc.phone, 'Recipient consent and a valid number are required.', 409)
    await sendPdf(db, doc.id, cfg, fetcher, true)
    res.json(entryView(await entries.findOne({ id: doc.id })))
  })
  app.get(
    '/api/entries/:id/pdf',
    requireAdmin,
    async (req, res, next) => {
      check(validId(req.params.id))
      req.receipt = await entries.findOne({ id: req.params.id })
      next()
    },
    receiptPDF(cfg)
  )
}

export function receiptPDF(cfg) {
  return async (req, res) => {
    const doc = req.receipt
    check(doc, 'Receipt unavailable.', 404)
    res
      .attachment(doc.id + '.pdf')
      .type('application/pdf')
      .send(await brandedPDF(req, doc, cfg.APP_URL))
  }
}
