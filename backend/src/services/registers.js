import { publicCommittee } from './village.js'
import { check, amountPaise, clean, dayValid, localTime, identity } from '../domain/accounts.js'
import { postEntry } from '../db/ledger.js'
import { settings } from '../db/connection.js'
import { can } from './access.js'
import { randomUUID } from 'node:crypto'
import QRCode from 'qrcode'

const tables = {
  beneficiaries: [
    'welfare',
    'Confidential families',
    'name familyCode contact address dependents:number assistance:Medical|Marriage|Widow|Orphan|Family status:Review|Eligible|Inactive notes?',
  ],
  students: ['school', 'Admissions', 'name admission className parent:member phone address photo:image?'],
  teachers: ['school', 'Teachers', 'name subject phone address? salary:money?'],
  classes: ['school', 'Classes', 'name teacher schedule'],
  attendance: ['school', 'Attendance', 'student:student date:date status:Present|Absent|Leave notes?'],
  exams: [
    'school',
    'Exam results',
    'student:student date:date exam subject marks:number maximum:number notes?',
  ],
  fees: ['school', 'School fees', 'student:student month:month amount:money description'],
  property: ['office', 'Property & assets', 'name category location custodian value:money? notes?'],
  payroll: [
    'office',
    'Salary payments',
    'name fund:fund position:Imam|Muazzin|Teacher|Other month:month amount:money',
  ],
  bills: [
    'office',
    'Utility & maintenance bills',
    'name fund:fund category:Electricity|Water|Cleaning|Maintenance|Construction|Books|Stationery|Other date:date amount:money notes?',
  ],
  collections: [
    'admin',
    'Friday & box collections',
    'name fund:fund category:Friday|Donation-box|Other date:date amount:money witness',
  ],
  recurring: ['office', 'Monthly expenses', 'name fund:fund category start:month amount:money'],
  budgets: ['books', 'Budget planner', 'name fund:fund month:month amount:money'],
  categories: ['books', 'Custom categories', 'name direction:Income|Expense'],
  opening: ['books', 'Opening balances', 'fund:fund account:Cash|Bank amount:money date:date'],
  transfers: [
    'books',
    'Cash ↔ bank',
    'fund:fund direction:Deposit|Withdrawal date:date amount:money reference',
  ],
  reconciliation: ['books', 'Bank reconciliation', 'fund:fund date:date bankBalance:number reference notes?'],
  campaigns: ['campaigns', 'Fundraising', 'name fund:fund target:money end:date description photo:image?'],
  events: [
    'community',
    'Events & announcements',
    'name date:date type:Event|Juma|Janaza|Notice|Ramadan details',
  ],
  lessons: ['community', 'Daily Quran & Hadith', 'date:date type:Quran|Hadith text reference'],
  ramadan: ['community', 'Ramadan calendar', 'date:date sehri:time iftar:time'],
  committee: ['community', 'Committee directory', 'name designation contact? photo:image?'],
  slides: ['community', 'Homepage gallery', 'name caption photo:image'],
  brand: [
    'admin',
    'Site & receipt branding',
    'contact? logo:image? watermark:image? stamp:image? signature:image? language:English|Hindi|Urdu footer?',
  ],
  gateway: ['admin', 'Payment settings', 'upiId? payee? bankInstructions?'],
  families: [
    'houses',
    'Family profiles',
    'owner:house houseNumber head members address mobile fund:fund amount:money? billing:Manual|Automatic|Exempt start:month',
  ],
  alerts: ['community', 'Member notices', 'recipient:member message'],
  refunds: ['books', 'Refund register', 'originalReceipt date:date amount:money reason'],
}
export const schema = Object.fromEntries(
  Object.entries(tables).map(([k, [right, title, fields]]) => [
    k,
    {
      right,
      title,
      fields: fields.split(' ').map((f) => {
        const [key, type = 'text'] = f.replace('?', '').split(':')
        return { key, type, required: !f.endsWith('?') }
      }),
    },
  ])
)
export const publicKinds = ['campaigns', 'events', 'lessons', 'ramadan', 'committee', 'slides', 'brand']
const unique = {
  beneficiaries: ['familyCode'],
  students: ['admission'],
  attendance: ['student', 'date'],
  families: ['owner', 'fund'],
  opening: ['fund', 'account'],
  ramadan: ['date'],
  gateway: [],
  brand: [],
  transfers: ['fund', 'reference'],
  fees: ['student', 'month', 'description'],
  budgets: ['fund', 'month'],
  classes: ['name'],
}
const payable = ['payroll', 'bills', 'fees', 'collections', 'refunds']
const now = () => localTime().slice(0, 10)
export function validateImage(value) {
  if (!value) return ''
  check(
    typeof value === 'string' &&
      value.length < 480000 &&
      /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(value),
    'Upload a JPG or PNG below 350 KB.'
  )
  const b = Buffer.from(value.split(',')[1], 'base64')
  check(
    b.subarray(0, 3).toString('hex') === 'ffd8ff' || b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
    'Invalid image.'
  )
  return value
}
export async function controls(db) {
  const pay = await db.collection('registers').findOne({ kind: 'gateway', deleted: false })
  const link = pay?.upiId
    ? 'upi://pay?' + new URLSearchParams({ pa: pay.upiId, pn: pay.payee || 'Committee', cu: 'INR' })
    : ''
  return {
    upiId: pay?.upiId || '',
    link,
    qr: link ? await QRCode.toDataURL(link) : '',
    bank: pay?.bankInstructions || '',
  }
}
export async function campaign(db, id, fund) {
  if (!id) return {}
  const c = await db
    .collection('registers')
    .findOne({ _id: clean(id, 60, true), kind: 'campaigns', deleted: false, fund })
  check(c, 'Choose a valid campaign.')
  return { campaign: c._id, purpose: 'Campaign • ' + c.name.slice(0, 72) }
}
export async function showcase(db) {
  const docs = await db
    .collection('registers')
    .find(
      { kind: { $in: publicKinds }, deleted: false },
      {
        projection: {
          _id: 1,
          kind: 1,
          name: 1,
          caption: 1,
          photo: 1,
          description: 1,
          target: 1,
          end: 1,
          fund: 1,
          date: 1,
          type: 1,
          details: 1,
          sehri: 1,
          iftar: 1,
          text: 1,
          reference: 1,
          designation: 1,
          contact: 1,
          logo: 1,
        },
      }
    )
    .sort({ date: -1 })
    .toArray()
  for (const doc of docs.filter((d) => d.kind === 'campaigns')) {
    const rows = await db.collection('entries').find({ campaign: doc._id, status: 'posted' }).toArray()
    doc.raised = rows.filter((e) => e.type === 'income').reduce((n, e) => n + e.paise, 0)
    doc.spent = rows.filter((e) => e.type === 'expense').reduce((n, e) => n + e.paise, 0)
  }
  return docs.concat((await publicCommittee(db)).map((r) => ({ ...r, kind: 'committee' })))
}
export async function schedule(db) {
  const month = now().slice(0, 7)
  const reg = db.collection('registers')
  for await (const r of reg.find({
    kind: { $in: ['families', 'recurring'] },
    deleted: false,
    start: { $lte: month },
  })) {
    if (r.kind === 'families' && r.billing === 'Automatic') {
      const h = await db.collection('houses').findOne({ _id: r.owner, active: true })
      if (!h) continue
      await issue(db, r, h, month)
    } else if (r.kind === 'recurring') {
      const _id = r._id + '-' + month
      await reg.updateOne(
        { _id },
        {
          $setOnInsert: {
            kind: 'bills',
            name: r.name,
            category: r.category,
            fund: r.fund,
            date: month + '-01',
            amount: r.amount,
            version: 1,
            deleted: false,
            generated: true,
          },
        },
        { upsert: true }
      )
    }
  }
}
async function issue(db, r, h, month) {
  const { owner, fund } = r
  await db
    .collection('dues')
    .updateOne(
      { _id: [owner, fund, month].join(':') },
      { $setOnInsert: { owner, label: h.label, amount: amountPaise(r.amount), month, fund } },
      { upsert: true }
    )
}
export function registers(app, db) {
  const reg = db.collection('registers'),
    entries = db.collection('entries')
  app.get('/api/showcase', async (req, res) => res.json(await showcase(db)))
  app.get('/api/tools', async (req, res) => {
    const u = req.user
    const allowed = Object.keys(schema).filter((k) => k !== 'gateway' && can(u, schema[k].right))
    const rows = await reg
      .find({ kind: { $in: allowed } })
      .sort({ updated: -1 })
      .toArray()
    const children = await reg.find({ kind: 'students', parent: u._id, deleted: false }).toArray()
    const family = await reg
      .find({
        deleted: false,
        $or: [
          { kind: 'alerts', recipient: u._id },
          { kind: 'families', owner: u._id },
          { student: { $in: children.map((c) => c._id) } },
        ],
      })
      .toArray()
    const members = allowed.some((k) => ['students', 'alerts', 'families'].includes(k))
      ? await db
          .collection('users')
          .find({ role: 'viewer', active: true }, { projection: { fullName: 1 } })
          .toArray()
      : []
    const houses = can(u, 'houses') ? await db.collection('houses').find().toArray() : []
    const notices = await db
      .collection('confirmations')
      .find({ payer: u._id })
      .sort({ created: -1 })
      .limit(30)
      .project({ kind: 1, state: 1, label: 1, reason: 1 })
      .toArray()
    res.json({
      schema: Object.fromEntries(allowed.map((k) => [k, schema[k]])),
      rows,
      members,
      houses,
      children,
      family,
      notices,
      canPay: u.role === 'admin',
      canAudit: can(u, 'audit'),
      canReport: can(u, 'reports'),
      canBook: can(u, 'books'),
    })
  })
  app.get('/api/methods', async (req, res) => {
    check(req.user.role === 'admin', 'Administrator only.', 403)
    if (req.query.fund) {
      const s = await settings(db),
        f = req.query.fund
      check(['masjid', 'madrasa'].includes(f))
      const upiId = s[f + 'Upi']
      const link =
        'upi://pay?' +
        new URLSearchParams({ pa: upiId, pn: s[f], cu: 'INR' }).toString().replaceAll('+', '%20')
      return res.json({ upiId, qr: upiId ? await QRCode.toDataURL(link) : '' })
    }
    res.json(await controls(db))
  })
  app.post('/api/record', async (req, res) => {
    const { user: u, body: b } = req
    const kind = clean(b.kind, 40, true),
      model = schema[kind]
    check(Object.hasOwn(schema, kind) && can(u, model.right), 'No permission for this register.', 403)
    const id = clean(b.id, 90) || randomUUID()
    const before = await reg.findOne({ _id: id })
    check(!b.id || (before?.kind === kind && before.version === b.version), 'Refresh and retry.', 409)
    const stamp = { actor: u._id, updated: new Date() }
    const fields = {}
    if (b.action === 'archive' || b.action === 'restore') {
      check(before && !before.receipt && !before.posting, 'Posted items are permanent.')
      fields.deleted = b.action === 'archive'
    } else if (b.action === 'post') {
      check(
        before && !before.deleted && !before.receipt && payable.includes(kind) && u.role === 'admin',
        'Ledger permission required.',
        403
      )
      const mode = clean(b.mode, 20, true),
        ref = clean(b.ref, 65, mode !== 'Cash')
      check(['Cash', 'UPI', 'QR code', 'Bank transfer', 'Cheque', 'Other'].includes(mode))
      const student = kind === 'fees' ? await reg.findOne({ _id: before.student, kind: 'students' }) : null
      const original =
        kind === 'refunds'
          ? await entries.findOne({ id: before.originalReceipt, status: 'posted', type: 'income' })
          : null
      if (kind === 'refunds')
        check(
          original &&
            original.mode !== 'Razorpay' &&
            !original.rentalId &&
            !original.dueId &&
            amountPaise(before.amount) <= original.paise,
          'Only standalone manual income can be refunded here. Use Razorpay for online refunds.'
        )
      const draft = {
        fund: original?.fund || before.fund || 'madrasa',
        type: ['fees', 'collections'].includes(kind) ? 'income' : 'expense',
        party: original?.party || student?.name || before.name,
        phone: '',
        consent: false,
        mode,
        ref,
        purpose: (original
          ? 'Refund ' + original.id
          : before.category || before.position || before.description || model.title
        ).slice(0, 90),
        when: localTime(),
        paise: amountPaise(before.amount),
        note: kind + ' ' + id,
        anonymous: true,
      }
      const locked = await reg.findOneAndUpdate(
        { _id: id, version: b.version, receipt: { $exists: false } },
        { $set: { posting: before.posting || draft } },
        { returnDocument: 'after' }
      )
      check(locked, 'Already updated.', 409)
      const { doc } = await postEntry(
        db,
        locked.posting,
        'register:' + id,
        u._id,
        identity(await settings(db)),
        {
          ...(student ? { payer: student.parent } : {}),
          ...(original ? { manualRefund: original.id, campaign: original.campaign } : {}),
          registerId: id,
        }
      ).catch(async (e) => {
        if (e.duplicateTransfer)
          await reg.updateOne({ _id: id, version: b.version }, { $unset: { posting: '' } })
        throw e
      })
      fields.receipt = doc.id
    } else {
      check(
        !before?.receipt && !before?.posting && !before?.deleted,
        'Restore archived rows first. Posted records are locked.'
      )
      for (const f of model.fields) {
        const raw = b.values?.[f.key]
        let v =
          f.type === 'image' ? validateImage(raw) : clean(raw, f.key === 'name' ? 75 : 300, f.required, f.key)
        check(!f.required || v, 'Required: ' + f.key)
        if (v) {
          if (f.type === 'money') amountPaise(v)
          if (f.type === 'number') check(Number.isFinite(Number(v)) && Number(v) >= 0)
          if (f.type === 'date') check(dayValid(v))
          if (f.type === 'month') check(/^20\d\d-(0[1-9]|1[012])$/.test(v))
          if (f.type === 'time') check(/^([01]\d|2[0-3]):[0-5]\d$/.test(v))
          if (f.type === 'fund') check(['masjid', 'madrasa'].includes(v))
          if (f.type.includes('|')) check(f.type.split('|').includes(v))
          if (f.type === 'member')
            check(await db.collection('users').findOne({ _id: v, role: 'viewer', active: true }))
          if (f.type === 'student') check(await reg.findOne({ _id: v, kind: 'students', deleted: false }))
          if (f.type === 'house') check(await db.collection('houses').findOne({ _id: v }))
        }
        fields[f.key] = v
      }
      if (kind === 'families' && fields.billing === 'Automatic')
        check(fields.amount, 'Set monthly contribution.')
      if (kind === 'gateway' && fields.upiId)
        check(/^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(fields.upiId), 'Invalid UPI address.')
      if (kind === 'exams')
        check(+fields.maximum > 0 && +fields.marks <= +fields.maximum, 'Check maximum marks.')
      if (unique[kind])
        fields.slot = JSON.stringify([kind, ...unique[kind].map((k) => fields[k].toLowerCase())])
      fields.deleted = false
    }
    if (before) {
      const result = await reg.updateOne(
        { _id: id, version: b.version, ...(!fields.receipt ? { posting: { $exists: false } } : {}) },
        { $set: { ...stamp, ...fields }, $inc: { version: 1 } }
      )
      check(result.modifiedCount, 'Refresh and retry.', 409)
    } else await reg.insertOne({ _id: id, kind, ...fields, ...stamp, version: 1 })
    await db
      .collection('revisions')
      .insertOne({ kind, id, actor: u._id, at: new Date(), before, action: b.action || 'create' })
    res.json({ id, receipt: fields.receipt })
  })
  app.post('/api/advance', async (req, res) => {
    check(can(req.user, 'houses'), 'Permission required.', 403)
    const r = await reg.findOne({ _id: clean(req.body.id, 80, true), kind: 'families', deleted: false })
    check(r?.amount && r.billing !== 'Exempt', 'Set a rate first.')
    const h = await db.collection('houses').findOne({ _id: r.owner, active: true })
    const month = clean(req.body.month, 7, true)
    check(
      h && /^20\d\d-(0[1-9]|1[012])$/.test(month) && month >= now().slice(0, 7),
      'Choose an active house and a current or future month.'
    )
    await issue(db, r, h, month)
    res.json({ ok: true })
  })
}
