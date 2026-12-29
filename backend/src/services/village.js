import { villagePdf } from './villagePdf.js'
import { randomUUID } from 'node:crypto'
import {
  check,
  clean,
  amountPaise,
  dayValid,
  localTime,
  parseEntry,
  identity,
  funds,
} from '../domain/accounts.js'
import { settings } from '../db/connection.js'
import { postEntry } from '../db/ledger.js'
import { balances } from '../routes/community.js'
import { verify, random } from '../utils/auth.js'
import { checkCode } from './access.js'
import { limit } from '../middleware/rateLimit.js'

const required = (s, n = 80) => clean(s, n, true)
const note = (s) => clean(String(s || '').replace(/[\r\n]+/g, ' '), 1600)
const date = (s) => {
  check(dayValid(s), 'Choose a valid date')
  return s
}
const month = (s) => {
  check(typeof s === 'string' && /^20\d\d-(0[1-9]|1[012])$/.test(s), 'Choose a month')
  return s
}
const phone = (s) => {
  const v = clean(s, 10)
  check(!v || /^[6-9]\d{9}$/.test(v), 'Check mobile number')
  return v
}
const photo = (s) => {
  if (!s) return ''
  check(
    typeof s === 'string' && s.length <= 470000 && /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(s),
    'Select a smaller image'
  )
  return s
}
const permit = (ok) => check(ok, 'Permission denied.', 403)
const rights = ['manage', 'meetings', 'staff', 'documents', 'request', 'approve', 'reports']
const roles = [
  'Fund admin',
  'President',
  'Vice President',
  'Secretary',
  'Treasurer',
  'Collector',
  'Member',
  'Auditor',
]
const active = () => ({
  active: true,
  start: { $lte: localTime().slice(0, 10) },
  end: { $gte: localTime().slice(0, 10) },
})
export async function publicCommittee(db) {
  return db
    .collection('village')
    .find(
      { kind: 'committee', publish: true, ...active() },
      { projection: { name: 1, designation: 1, photo: 1, fund: 1, start: 1, end: 1 } }
    )
    .toArray()
}
export function village(app, db, cfg) {
  const records = db.collection('village'),
    houses = db.collection('houses'),
    users = db.collection('users'),
    dues = db.collection('dues'),
    entries = db.collection('entries'),
    rules = db.collection('villageRules')
  async function context(u, fund) {
    check(funds.includes(fund))
    const root = u.role === 'admin'
    const seats = await records.find({ kind: 'committee', fund, login: u._id, ...active() }).toArray()
    const permissions = [...new Set(seats.flatMap((r) => r.rights))]
    const manage = root || permissions.includes('manage')
    return { root, permissions: manage ? rights : permissions, manage, member: root || seats.length > 0 }
  }
  app.get('/api/village/pdf', async (req, res) =>
    villagePdf(db, req, res, await context(req.user, req.query.fund))
  )
  app.get('/api/village', async (req, res) => {
    const u = req.user,
      fund = req.query.fund,
      period = month(req.query.month)
    const c = await context(u, fund),
      has = (k) => c.permissions.includes(k)
    const kinds = ['committee', 'meeting', 'document', 'expense', 'staff', 'attendance'].filter(
      (k) =>
        ({
          committee: c.member,
          meeting: c.member,
          document: has('documents'),
          expense: has('request') || has('approve') || has('staff'),
          staff: has('staff'),
          attendance: has('staff'),
        })[k]
    )
    const rows = await records
      .find({ fund, kind: { $in: kinds } })
      .sort({ updated: -1 })
      .toArray()
    const visible = rows
      .filter((r) => r.kind !== 'expense' || has('approve') || r.by === u._id || (has('staff') && r.staff))
      .map((r) => {
        if (r.kind === 'committee' && !c.manage)
          return {
            _id: r._id,
            kind: r.kind,
            name: r.name,
            designation: r.designation,
            photo: r.photo,
            start: r.start,
            end: r.end,
            active: r.active,
          }
        return r
      })
    const result = {
      ...c,
      fund,
      period,
      rows: visible,
      roles,
      rights,
      policy: (await rules.findOne({ _id: fund })) || {},
      today: localTime().slice(0, 10),
    }
    if (!c.root) delete result.policy.closures
    if (c.root) {
      result.accounts = await users
        .find({ role: 'viewer', active: true }, { projection: { fullName: 1, rights: 1, allowCash: 1 } })
        .toArray()
      result.history = await records.find({ kind: 'transfer' }).sort({ updated: -1 }).toArray()
      result.backup = !!cfg.BACKUP_DIR
      result.latest = await db
        .collection('backupChecks')
        .findOne({}, { sort: { verified: -1 }, projection: { verified: 1 } })
      result.mfa = !!u.totp
    }
    if (c.manage || has('reports')) {
      const bills = await balances(db, await dues.find({ fund, month: { $lte: period } }).toArray())
      const homes = await houses
        .find({}, { projection: { qr: 0 } })
        .sort({ label: 1 })
        .toArray()
      result.count = homes.filter((h) => h.active).length
      result.people = homes.filter((h) => h.active).reduce((n, h) => n + (h.members || 0), 0)
      if (c.manage) {
        result.homes = homes.map((h) => {
          if (!c.root) delete h[fund === 'masjid' ? 'madrasaRate' : 'masjidRate']
          return h
        })
        result.bills = bills.map(({ owner, month, amount, paid, outstanding }) => ({
          owner,
          month,
          amount,
          paid,
          outstanding,
        }))
      }
      const current = bills.filter((b) => b.month === period)
      result.expected = current.reduce((n, b) => n + b.amount, 0)
      result.remaining = current.reduce((n, b) => n + Math.max(0, b.outstanding), 0)
      result.arrears = bills
        .filter((b) => b.month < period)
        .reduce((n, b) => n + Math.max(0, b.outstanding), 0)
      result.trend = await entries
        .aggregate([
          { $match: { fund, status: 'posted', test: { $ne: true } } },
          {
            $group: {
              _id: { $substrBytes: ['$when', 0, 7] },
              income: { $sum: { $cond: [{ $eq: ['$type', 'income'] }, '$paise', 0] } },
              expense: { $sum: { $cond: [{ $eq: ['$type', 'expense'] }, '$paise', 0] } },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray()
      result.collectors = await entries
        .aggregate([
          { $match: { fund, fieldCash: true, status: 'posted', when: { $regex: '^' + period } } },
          {
            $group: {
              _id: '$by',
              total: { $sum: '$paise' },
              received: { $sum: { $cond: [{ $eq: ['$custody', 'Received'] }, '$paise', 0] } },
            },
          },
        ])
        .toArray()
      result.corrections = await entries
        .find(
          { fund, status: 'void' },
          { projection: { id: 1, voidBy: 1, voidReason: 1, when: 1, paise: 1 } }
        )
        .sort({ when: -1 })
        .limit(100)
        .toArray()
    }
    res.json(result)
  })
  async function transfer(u, b) {
    permit(u.role === 'admin')
    const to = required(b.to, 40)
    check(u.totp, 'Enable your authenticator before transferring.')
    await checkCode(db, u, b.code)
    const topology = await db.admin().command({ hello: 1 })
    check(
      topology.setName || topology.msg === 'isdbgrid',
      'Transfer needs MongoDB Atlas or a replica set. No roles changed.',
      409
    )
    const session = db.client.startSession()
    try {
      await session.withTransaction(async () => {
        const change = async (name, from, role) => {
          const r = await users.updateOne(
            {
              _id: name,
              role: from,
              active: true,
              ...(from === 'admin' ? { version: u.version } : { totp: { $type: 'string', $ne: '' } }),
            },
            {
              $set: { role, version: random(), rights: [], allowCash: false, position: 'Member' },
              $unset: { resetHash: '', emailReset: '', emailDraft: '', expires: '' },
            },
            { session }
          )
          check(r.modifiedCount, 'Select an active member who has enabled 2FA. Sign in again if needed.', 409)
        }
        await change(u._id, 'admin', 'viewer')
        await change(to, 'viewer', 'admin')
        await records.updateMany(
          { kind: 'committee', login: u._id },
          { $set: { rights: [], active: false }, $unset: { slot: '' } },
          { session }
        )
        await db.collection('sessions').deleteMany({ name: { $in: [u._id, to] } }, { session })
        await records.insertOne(
          { _id: randomUUID(), kind: 'transfer', by: u._id, to, updated: new Date() },
          { session }
        )
      })
    } finally {
      await session.endSession()
    }
  }
  app.post('/api/village', async (req, res) => {
    const u = req.user,
      b = req.body,
      { action, fund } = b,
      c = await context(u, fund),
      has = (k) => c.permissions.includes(k)
    const ok = (more = {}) => res.json({ ok: true, ...more })
    await limit(db, 'village', u._id, 100)
    if (
      ['transfer', 'policy', 'close', 'committee', 'link', 'pay', 'approve', 'reject', 'collector'].includes(
        action
      )
    ) {
      await limit(db, 'reauth', u._id, 40)
      check(await verify(u, b.current), 'Confirm your current password.', 403)
    }
    if (action === 'transfer') {
      await transfer(u, b)
      return ok({ logout: true })
    }
    if (action === 'collector') {
      permit(c.root)
      const r = await users.updateOne(
        { _id: required(b.to, 40), role: 'viewer', active: true, rights: 'collect' },
        { $set: { allowCash: b.enable === true, version: random() } }
      )
      check(r.modifiedCount, 'Assign the Collector permission in Login & security first.')
      return ok()
    }
    if (action === 'policy') {
      permit(c.root)
      await rules.updateOne(
        { _id: fund },
        {
          $set: {
            limit: b.limit ? amountPaise(b.limit) : 0,
            monthly: b.monthly ? amountPaise(b.monthly) : 0,
          },
        },
        { upsert: true }
      )
      if (b.limit && amountPaise(b.limit) > 0) {
        await records.updateMany(
          { fund, kind: 'expense', state: 'Approved', reviewer: { $exists: false }, amount: { $gte: amountPaise(b.limit) } },
          { $set: { state: 'Pending' } }
        )
      }
      return ok()
    }
    if (action === 'close') {
      permit(c.root)
      const year = Number(b.year)
      check(Number.isInteger(year) && year >= 2000 && year <= 2098)
      const until = year + 1 + '-04-01'
      check(until <= localTime().slice(0, 10), 'Only completed financial years may be closed.')
      check(
        !(await rules.findOne({ _id: fund, closedBefore: { $gte: until } })),
        'This year is already closed.',
        409
      )
      check(
        !(await records.findOne({
          fund,
          kind: 'expense',
          state: { $in: ['Pending', 'Approved'] },
          date: { $lt: until },
        })),
        'Resolve open expenses first.'
      )
      const r = await rules.updateOne(
        { _id: fund },
        { $max: { closedBefore: until }, $push: { closures: { until, by: u._id, at: new Date() } } },
        { upsert: true }
      )
      return ok({ changed: r.modifiedCount })
    }
    if (action === 'link') {
      permit(c.root)
      const owner = required(b.owner, 40),
        login = clean(b.login, 40)
      if (login) {
        check(await users.findOne({ _id: login, role: 'viewer', active: true }), 'Select an active member.')
        check(!(await houses.findOne({ owner: login })), 'This member already has a household.')
      }
      const h = await houses.findOne({ owner, villageId: { $exists: true } })
      check(h && owner.startsWith('~'), 'Use an independent home.')
      check(
        !(await db
          .collection('confirmations')
          .findOne({ dueId: { $in: await dues.distinct('_id', { owner }) }, slot: { $exists: true } })),
        'Resolve pending UPI first.',
        409
      )
      await houses.updateOne({ owner }, login ? { $set: { linked: login } } : { $unset: { linked: '' } })
      return ok()
    }
    if (action === 'house' || action === 'import') {
      permit(c.root)
      const rows = action === 'house' ? [b] : b.rows
      check(Array.isArray(rows) && rows.length && rows.length <= 500, 'Import 1–500 houses at a time.')
      const parsed = rows.map((x) => {
        const number = required(x.number, 32).normalize('NFKC').toUpperCase(),
          head = required(x.head, 48),
          members = Number(x.members || 1)
        check(Number.isInteger(members) && members >= 1 && members < 1000, 'Check family size.')
        return {
          number,
          head,
          houseKey: number.replace(/\s/g, ''),
          members,
          ward: clean(x.ward, 60),
          address: clean(x.address, 160),
          father: clean(x.father, 60),
          mobile: phone(x.mobile),
          active: x.active !== false,
          masjidRate: x.masjidRate ? amountPaise(x.masjidRate) : 0,
          madrasaRate: x.madrasaRate ? amountPaise(x.madrasaRate) : 0,
        }
      })
      const keys = parsed.map((h) => h.houseKey)
      const editing = action === 'house' && b.owner ? required(b.owner, 40) : null
      check(
        new Set(keys).size === keys.length &&
          !(await houses.findOne({ houseKey: { $in: keys }, owner: { $ne: editing } })),
        'Duplicate house number. Check the register.',
        409
      )
      if (editing) check(await houses.findOne({ owner: editing }), 'House missing')
      for (const h of parsed) {
        const previous = editing && (await houses.findOne({ owner: editing }))
        const seq = previous?.villageId
          ? null
          : await rules.findOneAndUpdate(
              { _id: 'sequence' },
              { $inc: { n: 1 } },
              { upsert: true, returnDocument: 'after' }
            )
        const villageId = previous?.villageId || 'RSP-' + String(seq.n).padStart(4, '0')
        const owner = editing || '~' + villageId,
          label = villageId + ' · ' + h.head
        await houses.updateOne(
          { _id: owner },
          { $set: { ...h, villageId, owner, label, labelKey: label.toLowerCase() } },
          { upsert: !editing }
        )
      }
      return ok({ count: parsed.length })
    }
    if (action === 'issue') {
      permit(c.root)
      const period = month(b.month),
        policy = await rules.findOne({ _id: fund })
      const list = await houses
        .find({ active: true, ...(b.owner ? { owner: required(b.owner, 40) } : {}) })
        .toArray()
      let count = 0
      for (const { owner, label, ...home } of list) {
        const family = await db
          .collection('registers')
          .findOne({ kind: 'families', owner, fund, deleted: false })
        if (family?.billing === 'Exempt') continue
        const amount =
          home[fund + 'Rate'] || (family?.amount ? amountPaise(family.amount) : 0) || policy?.monthly
        if (!amount) continue
        const r = await dues.updateOne(
          { owner, fund, month: period },
          {
            $setOnInsert: { _id: [owner, fund, period].join(':'), owner, label, month: period, fund, amount },
          },
          { upsert: true }
        )
        count += r.upsertedCount
      }
      return ok({ count })
    }
    const id = clean(b.id, 64)
    const old = id ? await records.findOne({ _id: id, fund }) : null
    if (id) check(old, 'Record not found', 404)
    const base = { updated: new Date(), editor: u._id }
    if (['approve', 'reject', 'pay'].includes(action)) {
      check(old?.kind === 'expense')
      if (action !== 'pay') {
        permit(has('approve') && old.by !== u._id)
        const r = await records.updateOne(
          { _id: id, state: 'Pending' },
          {
            $set: {
              ...base,
              state: action === 'approve' ? 'Approved' : 'Rejected',
              reviewer: u._id,
              reviewed: new Date(),
              reason: action === 'reject' ? required(b.reason, 200) : '',
            },
            ...(action === 'reject' ? { $unset: { slot: '' } } : {}),
          }
        )
        check(r.modifiedCount, 'Already reviewed.', 409)
        return ok()
      }
      permit(c.root)
      const p = await rules.findOne({ _id: fund })
      check(
        old.state === 'Approved' && (!p?.limit || old.amount < p.limit || old.reviewer),
        'Independent approval required.',
        409
      )
      const input = parseEntry({
        fund,
        type: 'expense',
        amount: (old.amount / 100).toFixed(2),
        party: old.name,
        mode: b.mode,
        ref: b.ref,
        purpose: old.purpose,
        when: localTime(),
        anonymous: true,
      })
      const key = 'village:' + id
      const prior = await entries.findOne({ key })
      const doc =
        prior ||
        (
          await postEntry(db, input, key, u._id, identity(await settings(db)), {
            villageExpense: id,
            registerId: id,
          })
        ).doc
      await records.updateOne(
        { _id: id, state: 'Approved' },
        { $set: { ...base, state: 'Paid', receipt: doc.id, paidAt: doc.when } }
      )
      return ok({ receipt: doc.id })
    }
    const kind = action
    check(!old || old.kind === kind)
    let row
    if (kind === 'committee') {
      permit(c.root)
      check(
        roles.includes(b.designation) && Array.isArray(b.rights) && b.rights.every((k) => rights.includes(k))
      )
      const login = clean(b.login, 40)
      if (login) check(await users.findOne({ _id: login, active: true }), 'Choose a registered account.')
      check(date(b.end) >= date(b.start), 'Check the term dates.')
      const activeSeat = b.active !== false
      row = {
        name: required(b.name),
        designation: b.designation,
        mobile: phone(b.mobile),
        login,
        start: b.start,
        end: b.end,
        photo: photo(b.photo),
        publish: b.publish === true,
        active: activeSeat,
        rights: b.designation === 'Fund admin' ? ['manage'] : b.rights,
      }
      if (login && activeSeat) row.slot = fund + ':seat:' + login
    } else if (kind === 'meeting') {
      permit(has('meetings'))
      check(/^\d\d:\d\d$/.test(b.time))
      row = {
        name: required(b.name),
        date: date(b.date),
        time: b.time,
        agenda: note(b.agenda),
        attendance: note(b.attendance),
        minutes: note(b.minutes),
        decisions: note(b.decisions),
      }
    } else if (kind === 'staff') {
      permit(has('staff'))
      row = {
        name: required(b.name),
        position: required(b.position),
        mobile: phone(b.mobile),
        start: date(b.start),
        salary: amountPaise(b.salary),
        active: b.active !== false,
      }
    } else if (kind === 'attendance') {
      permit(has('staff'))
      const worker = await records.findOne({ _id: required(b.staff), kind: 'staff', fund, active: true })
      check(worker && ['Present', 'Absent', 'Leave'].includes(b.status))
      row = {
        name: worker.name,
        staff: worker._id,
        date: date(b.date),
        status: b.status,
        slot: 'attendance:' + worker._id + ':' + b.date,
      }
    } else if (kind === 'document') {
      permit(has('documents'))
      row = { name: required(b.name), date: date(b.date), notes: note(b.notes), photo: photo(b.photo) }
      check(row.photo, 'Select a scanned image.')
    } else if (kind === 'expense') {
      permit(!id && (b.staff ? has('staff') : has('request')))
      const amount = amountPaise(b.amount),
        p = await rules.findOne({ _id: fund })
      check(!p?.closedBefore || date(b.date) >= p.closedBefore, 'Financial year closed.', 409)
      const independent = p?.limit && amount >= p.limit
      row = {
        name: required(b.name),
        purpose: required(b.purpose, 90),
        date: date(b.date),
        amount,
        state: independent || !c.root ? 'Pending' : 'Approved',
        photo: photo(b.photo),
      }
      if (b.staff) {
        const worker = await records.findOne({ _id: required(b.staff), kind: 'staff', fund, active: true })
        check(worker, 'Select active staff.')
        const period = month(b.month),
          advance = b.advance === true
        const slot = 'salary:' + worker._id + ':' + period
        const pay = await records
          .find({ fund, kind: 'expense', staff: worker._id, month: period, state: { $ne: 'Rejected' } })
          .toArray()
        check(!pay.some((e) => e.state !== 'Paid'), 'Finish the open salary request first.')
        const remaining = worker.salary - pay.reduce((n, r) => n + r.amount, 0)
        check(amount <= remaining, 'Salary exceeds the remaining monthly balance.')
        row = {
          ...row,
          staff: worker._id,
          month: period,
          name: worker.name,
          advance,
          purpose: (advance ? 'Advance' : 'Salary') + ' • ' + period,
          slot: slot + ':' + pay.length,
        }
      }
    } else check(false)
    const doc = { ...row, ...base, kind, fund, by: old?.by || u._id, _id: id || randomUUID() }
    if (old) {
      const result = await records.replaceOne({ _id: id, updated: old.updated }, doc)
      check(result.modifiedCount, 'Record changed. Refresh and retry.', 409)
    } else await records.insertOne(doc)
    return ok({ id: doc._id })
  })
}
