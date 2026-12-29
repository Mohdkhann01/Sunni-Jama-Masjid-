import writeExcelFile from 'write-excel-file/node'
import { localTime, check, clean, amountPaise } from '../domain/accounts.js'
import { can } from './access.js'
import { mkdir, rename, unlink, readdir } from 'node:fs/promises'
import { createWriteStream, createReadStream } from 'node:fs'
import { createGunzip } from 'node:zlib'
import { createHash, randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { BSON } from 'mongodb'
import { isAbsolute, join, basename } from 'node:path'
import { balances } from '../routes/community.js'
import { bill } from '../domain/rentals.js'

export async function verifyBackup(path) {
  const input = createReadStream(path),
    unzip = createGunzip()
  input.on('error', (e) => unzip.destroy(e))
  const hash = createHash('sha256')
  let count = 0
  const stream = createInterface({ input: input.pipe(unzip), crlfDelay: Infinity })
  for await (const line of stream) {
    const row = BSON.EJSON.parse(line)
    check(typeof row.name === 'string' && row.doc && Object.hasOwn(row.doc, '_id'), 'Invalid backup')
    hash.update(line + '\n')
    count++
  }
  check(count > 0, 'Empty backup')
  return { count, checksum: hash.digest('hex') }
}
export async function backup(db, cfg) {
  if (!cfg.BACKUP_DIR) return
  check(isAbsolute(cfg.BACKUP_DIR), 'Use an absolute private backup directory.')
  const dir = cfg.BACKUP_DIR
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const path = join(dir, 'sjm-' + localTime().slice(0, 10) + '.ndjson.gz')
  const files = await readdir(dir)
  const logs = db.collection('backupChecks'),
    name = basename(path)
  if (files.includes(name)) {
    const previous = await logs.findOne({ _id: name })
    const checkFile = await verifyBackup(path)
    check(!previous || previous.checksum === checkFile.checksum, 'Backup verification failed')
    await logs.updateOne({ _id: name }, { $set: { ...checkFile, verified: new Date() } }, { upsert: true })
    return
  }
  let count = 0
  const hash = createHash('sha256')
  async function* records() {
    for (const { name } of await db.listCollections().toArray()) {
      if (['limits', 'sessions', 'recovery'].includes(name) || name.startsWith('system.')) continue
      for await (const doc of db.collection(name).find({})) {
        const line = BSON.EJSON.stringify({ name, doc }) + '\n'
        hash.update(line)
        count++
        yield line
      }
    }
  }
  const tmp = path + '.' + randomUUID() + '.tmp'
  try {
    await pipeline(records(), createGzip(), createWriteStream(tmp, { mode: 0o600, flags: 'wx' }))
    const verified = await verifyBackup(tmp)
    check(verified.count === count && verified.checksum === hash.digest('hex'), 'Backup verification failed')
    await rename(tmp, path)
    await logs.updateOne({ _id: name }, { $set: { ...verified, verified: new Date() } }, { upsert: true })
  } finally {
    await unlink(tmp).catch(() => {})
  }
  for (const f of files
    .filter((f) => /^sjm-\d{4}-\d\d-\d\d\.ndjson\.gz$/.test(f))
    .sort()
    .slice(0, -13))
    await unlink(join(dir, f))
}
export function books(app, db) {
  app.get('/api/today', async (req, res) => {
    check(req.user.role === 'admin', 'No access.', 403)
    const today = localTime().slice(0, 10)
    const [daily, pending, review, backup, failed, opening, flagged, expenses, recoveries, dues] =
      await Promise.all([
        db
          .collection('entries')
          .aggregate([
            { $match: { status: 'posted', test: { $ne: true }, when: { $lte: today + 'T23:59' } } },
            {
              $group: {
                _id: '$type',
                total: { $sum: '$paise' },
                today: { $sum: { $cond: [{ $gte: ['$when', today + 'T00:00'] }, '$paise', 0] } },
              },
            },
          ])
          .toArray(),
        db.collection('confirmations').countDocuments({ state: { $in: ['pending', 'processing'] } }),
        db.collection('orders').countDocuments({ needsReview: true }),
        db.collection('backupChecks').findOne({}, { sort: { verified: -1 } }),
        db.collection('journal').countDocuments({
          path: '/login',
          actor: req.user._id,
          status: 401,
          at: { $gte: new Date(Date.now() - 86400000) },
        }),
        db
          .collection('registers')
          .find({ deleted: false, kind: 'opening', date: { $lte: today } }, { projection: { amount: 1 } })
          .toArray(),
        db
          .collection('orders')
          .find({ needsReview: true }, { projection: { _id: 1 } })
          .limit(10)
          .toArray(),
        db
          .collection('village')
          .aggregate([
            { $match: { kind: 'expense', state: { $in: ['Pending', 'Approved'] } } },
            {
              $group: {
                _id: { fund: '$fund', state: '$state' },
                count: { $sum: 1 },
                amount: { $sum: '$amount' },
              },
            },
            { $sort: { '_id.fund': 1, '_id.state': 1 } },
          ])
          .toArray(),
        db.collection('recovery').countDocuments({ requested: { $gt: new Date(Date.now() - 86400000) } }),
        db
          .collection('dues')
          .find({ month: { $lte: today.slice(0, 7) } }, { projection: { amount: 1, owner: 1, fund: 1 } })
          .toArray(),
      ])
    const outstanding = await balances(db, dues)
    const collections = ['masjid', 'madrasa'].map((fund) => {
      const open = outstanding.filter((b) => b.fund === fund && b.outstanding > 0)
      return {
        fund,
        count: new Set(open.map((b) => b.owner)).size,
        amount: open.reduce((n, b) => n + b.outstanding, 0),
      }
    })
    const row = (k) => daily.find((x) => x._id === k) || { today: 0, total: 0 }
    res.json({
      today,
      income: row('income').today,
      expense: row('expense').today,
      balance:
        opening.reduce((n, r) => n + amountPaise(r.amount), 0) + row('income').total - row('expense').total,
      collections,
      expenses,
      recoveries,
      flagged: flagged.map((r) => r._id),
      pending,
      review,
      failed,
      backup: backup?.verified,
    })
  })
  app.get('/api/alerts', async (req, res) => {
    const u = req.user,
      admin = can(u, 'houses'),
      day = localTime().slice(0, 10)
    const messages = []
    const rows = await db
      .collection('entries')
      .find({ status: 'posted', $or: [{ dueId: { $exists: true } }, { rentalId: { $exists: true } }] })
      .project({ type: 1, status: 1, paise: 1, rentalId: 1, dueId: 1 })
      .toArray()
    const homes = await db
      .collection('houses')
      .find(admin ? {} : { linked: u._id, active: true }, { projection: { owner: 1, linked: 1, mobile: 1 } })
      .toArray()
    const owners = new Map(homes.map((h) => [h.owner, h]))
    const totals = new Map()
    for (const row of rows)
      if (row.dueId)
        totals.set(row.dueId, (totals.get(row.dueId) || 0) + (row.type === 'income' ? row.paise : -row.paise))
    for await (const d of db
      .collection('dues')
      .find(admin ? {} : { owner: { $in: [u._id, ...owners.keys()] } })) {
      const n = d.amount - (totals.get(d._id) || 0)
      const home = owners.get(d.owner)
      const phone = home?.mobile || home?.linked || d.owner
      if (n > 0)
        messages.push({
          message: d.label + ' · ' + d.fund + ' · ' + d.month + ' · ₹' + (n / 100).toFixed(2) + ' due',
          phone: admin && /^[6-9]\d{9}$/.test(phone) ? phone : '',
          href: '/pay.html#bills',
        })
    }
    for await (const item of db
      .collection('inventory')
      .find(can(u, 'rentals') ? {} : { 'loans.member': u._id })) {
      for (const l of item.loans)
        if (!l.cancelled && (can(u, 'rentals') || l.member === u._id)) {
          const b = bill(l, rows)
          if (!l.returned || b.outstanding > 0)
            messages.push({
              message:
                l.item +
                ' × ' +
                l.qty +
                ' · ' +
                (l.returned ? 'Returned' : l.due < day ? 'Overdue ' + l.due : 'Return by ' + l.due) +
                ' · ₹' +
                b.outstanding / 100 +
                ' due',
              phone: can(u, 'rentals') ? l.phone : '',
              href: can(u, 'rentals') ? '/' + item.fund + '-rentals.html' : '/pay.html#rent',
            })
        }
    }
    if (can(u, 'review')) {
      const count = await db
        .collection('confirmations')
        .countDocuments({ state: { $in: ['pending', 'processing'] } })
      if (count) messages.unshift({ message: count + ' payments awaiting review', href: '/pay.html?review' })
    }
    const failures = await db.collection('journal').countDocuments({
      path: '/login',
      actor: u._id,
      status: 401,
      at: { $gte: new Date(Date.now() - 86400000) },
    })
    if (failures >= 3)
      messages.push({ message: failures + ' failed sign-ins in 24 hours. Review your sessions.' })
    res.json(messages)
  })
  app.get('/api/books', async (req, res) => {
    check(can(req.user, 'reports') || can(req.user, 'books'), 'Reporting access required.', 403)
    const fund = clean(req.query.fund, 10) || 'all'
    check(['all', 'masjid', 'madrasa'].includes(fund))
    const from = clean(req.query.from, 10) || '1900-01-01',
      to = clean(req.query.to, 10) || localTime().slice(0, 10)
    check(
      /^\d{4}-\d\d-\d\d$/.test(from) && /^\d{4}-\d\d-\d\d$/.test(to) && from <= to,
      'Check the date range.'
    )
    const filter = fund === 'all' ? {} : { fund }
    const list = await db
      .collection('entries')
      .find(
        { ...filter, status: 'posted', when: { $lte: to + 'T23:59' } },
        { projection: { id: 1, mode: 1, paise: 1, when: 1, type: 1, purpose: 1, fund: 1 } }
      )
      .sort({ when: 1 })
      .toArray()
    const registers = await db
      .collection('registers')
      .find({
        ...filter,
        deleted: false,
        kind: { $in: ['opening', 'transfers', 'budgets', 'reconciliation'] },
      })
      .toArray()
    const opening = { Cash: 0, Bank: 0 },
      closing = { Cash: 0, Bank: 0 },
      lines = [],
      monthly = {},
      purpose = {},
      today = localTime().slice(0, 10)
    let income = 0,
      expense = 0,
      todayIncome = 0,
      todayExpense = 0
    function movement(date, account, delta, description, id, group) {
      closing[account] += delta
      if (date < from) opening[account] += delta
      else lines.push({ date, account, delta, description, id, fund: group })
    }
    for (const r of list) {
      const date = r.when.slice(0, 10),
        month = date.slice(0, 7),
        inc = r.type === 'income',
        n = inc ? r.paise : -r.paise
      movement(date, r.mode === 'Cash' ? 'Cash' : 'Bank', n, r.purpose, r.id, r.fund)
      if (date < from) continue
      if (inc) income += n
      else expense -= n
      if (date === today) {
        if (inc) todayIncome += n
        else todayExpense -= n
      }
      monthly[month] ??= { income: 0, expense: 0 }
      monthly[month][r.type] += r.paise
      const cat = r.fund + ' · ' + r.purpose
      purpose[cat] = (purpose[cat] || 0) + n
    }
    for (const r of registers.filter((x) => x.date <= to)) {
      if (r.kind === 'opening')
        movement(r.date, r.account, amountPaise(r.amount), 'Opening balance', r._id, r.fund)
      if (r.kind === 'transfers') {
        const n = amountPaise(r.amount) * (r.direction === 'Deposit' ? 1 : -1)
        movement(r.date, 'Bank', n, r.direction, r.reference, r.fund)
        movement(r.date, 'Cash', -n, r.direction, r.reference, r.fund)
      }
    }
    lines.sort((a, b) => a.date.localeCompare(b.date))
    const budgets = registers
      .filter((r) => r.kind === 'budgets' && r.month >= from.slice(0, 7) && r.month <= to.slice(0, 7))
      .map((r) => ({
        ...r,
        spent: list
          .filter((e) => e.type === 'expense' && e.fund === r.fund && e.when.startsWith(r.month))
          .reduce((a, e) => a + e.paise, 0),
      }))
    const statements = registers
      .filter((r) => r.kind === 'reconciliation' && r.date === to && r.fund === fund)
      .map((r) => ({ ...r, difference: Math.round(Number(r.bankBalance) * 100) - closing.Bank }))
    if (req.query.xlsx) {
      const raw = [
        ['Date', 'Book', 'Fund', 'INR', 'Category', 'Reference'],
        ...lines.map((l) => [l.date, l.account, l.fund, l.delta / 100, l.description, l.id]),
      ]
      const buf = await writeExcelFile(
        raw.map((row) => row.map((value) => ({ value, type: typeof value === 'number' ? Number : String })))
      ).toBuffer()
      return res.attachment('accounts.xlsx').send(buf)
    }
    res.json({
      opening,
      closing,
      income,
      expense,
      todayIncome,
      todayExpense,
      lines,
      monthly,
      purpose,
      budgets,
      statements,
      homes: await db.collection('houses').countDocuments(),
      pending: await db.collection('confirmations').countDocuments({ state: 'pending' }),
    })
  })
}
