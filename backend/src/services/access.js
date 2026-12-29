import { TOTP, Secret } from 'otpauth'
import QRCode from 'qrcode'
import { check, clean, userName } from '../domain/accounts.js'
import { verify, credentials, digest, random } from '../utils/auth.js'
import { limit } from '../middleware/rateLimit.js'
export const roles = {
  President: ['reports', 'review', 'audit'],
  Secretary: ['community', 'office', 'houses', 'campaigns'],
  Treasurer: ['handover', 'reports', 'books', 'ledger', 'review'],
  Collector: ['collect'],
  'Welfare Officer': ['welfare'],
  'Rental Manager': ['rentals'],
  'Madrasa Manager': ['school'],
  Auditor: ['reports', 'audit'],
  Parent: [],
  Member: [],
}
export const grants = [...new Set(Object.values(roles).flat())]
export function can(u, k) {
  return u?.role === 'admin' || !!u?.rights?.includes(k)
}
export const otp = (name, secret) =>
  new TOTP({ issuer: 'Sunni Jama Masjid', label: name, secret: secret || new Secret({ size: 20 }) })
export async function checkCode(db, u, code) {
  if (!u.totp) return
  const t = otp(u._id, u.totp)
  const now = Date.now()
  const delta = t.validate({ token: clean(code, 6), timestamp: now, window: 1 })
  check(delta !== null, 'Enter the current authenticator code.', 401)
  const n = Math.floor(now / 30000) + delta
  const r = await db
    .collection('users')
    .updateOne(
      { _id: u._id, version: u.version, $or: [{ otpStep: { $lt: n } }, { otpStep: { $exists: false } }] },
      { $set: { otpStep: n } }
    )
  check(r.modifiedCount, 'Use the next authenticator code.', 401)
}
export function access(app, db) {
  const users = db.collection('users'),
    sessions = db.collection('sessions'),
    audit = db.collection('journal')
  app.use('/api', (req, res, next) => {
    if (req.method === 'POST' && !['/verify', '/payments/receipt'].includes(req.path)) {
      const event = {
        path: req.path,
        actor: req.user?._id || 'guest',
        at: new Date(),
        action: clean(typeof req.body?.action === 'string' ? req.body.action : '', 40),
        target: [req.body?.kind, req.body?.id || req.body?.itemId || req.body?.requestId]
          .filter((v) => typeof v === 'string')
          .join(' ')
          .slice(0, 110),
        fields: Object.keys(req.body || {})
          .filter((k) => !/(password|secret|token|current|code|confirm)/i.test(k))
          .slice(0, 25),
        device: (req.get('user-agent') || '').slice(0, 120),
      }
      if (req.path === '/login' && typeof req.body?.name === 'string')
        event.actor = req.body.name.trim().toLowerCase().slice(0, 40)
      res.once('finish', () =>
        audit.insertOne({ ...event, status: res.statusCode }).catch(() => console.error('Audit write failed'))
      )
    }
    next()
  })
  app.post(
    [
      '/api/settings',
      '/api/users',
      '/api/entries/:id/void',
      '/api/record',
      '/api/aid',
      '/api/rentals',
      '/api/confirmations/:id',
    ],
    async (req, res, next) => {
      if (!req.user) return next()
      const path = req.path.toLowerCase().replace(/\/$/, '')
      const sensitive =
        path === '/api/record'
          ? ['archive', 'restore'].includes(req.body.action) || req.body.kind === 'gateway'
          : path === '/api/aid'
            ? req.body.action === 'pay'
            : path === '/api/rentals'
              ? req.body.action === 'cancel'
              : true
      if (!sensitive) return next()
      const secret = req.body._confirm
      delete req.body._confirm
      check(typeof secret === 'string' && secret.length > 0, 'Confirm your password to continue.', 403)
      await limit(db, 'reauth', req.user._id, 40)
      check(await verify(req.user, secret), 'Password incorrect. No changes saved.', 403)
      next()
    }
  )
  app.post('/api/recover', async (req, res) => {
    await limit(db, 'recover', req.ip, 5)
    const name = userName(req.body.name)
    await limit(db, 'committee-recovery', name, 3, 3600000)
    if (await users.findOne({ _id: name, active: true, role: 'viewer' }))
      await db
        .collection('recovery')
        .updateOne({ _id: name }, { $set: { requested: new Date() } }, { upsert: true })
    res.json({ ok: true })
  })
  app.post('/api/redeem', async (req, res) => {
    await limit(db, 'redeem', req.ip, 6)
    const _id = userName(req.body.name),
      token = digest(clean(req.body.token, 100, true).replace(/\s/g, '').toLowerCase())
    await limit(db, 'redeem-user', _id, 8)
    const match = () => ({
      _id,
      active: true,
      $or: [
        { role: 'viewer', resetHash: token, expires: { $gt: new Date() } },
        {
          'emailReset.hash': token,
          'emailReset.expires': { $gt: new Date() },
          $expr: { $eq: ['$version', '$emailReset.version'] },
        },
      ],
    })
    const u = await users.findOne(match())
    check(u, 'Invalid or expired reset code.', 403)
    // Recovery must not bypass an enrolled second factor.
    if (u.totp) await checkCode(db, u, req.body.code)
    check(!(await verify(u, req.body.password)), 'Choose a different password.')
    const c = await credentials(req.body.password)
    const r = await users.updateOne(
      { ...match(), version: u.version },
      { $set: c, $unset: { resetHash: '', expires: '', emailReset: '', emailDraft: '', resetTicket: '' } }
    )
    check(r.modifiedCount, 'Reset expired.', 409)
    await sessions.deleteMany({ name: _id })
    await db.collection('recovery').deleteOne({ _id })
    void app.locals.mail.send(u.verifiedEmail, 'changed')
    res.json({ ok: true })
  })
}
export function privateAccess(app, db) {
  const users = db.collection('users'),
    sessions = db.collection('sessions'),
    journal = db.collection('journal')
  app.get('/api/security', async (req, res) => {
    const u = req.user
    const devices = await sessions.find({ name: u._id, expireAt: { $gt: new Date() } }).toArray()
    res.json({
      mailEnabled: app.locals.mail.enabled,
      verifiedEmail: u.verifiedEmail || null,
      enabled: !!u.totp,
      devices: devices.map((s) => ({
        id: s._id,
        current: s._id === req.sessionId,
        device: s.device,
        at: s.created || s.expireAt,
      })),
      history: await journal.find({ actor: u._id, path: '/login' }).sort({ at: -1 }).limit(20).toArray(),
      ...(u.role === 'admin'
        ? {
            roles,
            grants,
            requests: await db
              .collection('recovery')
              .find({ requested: { $gt: new Date(Date.now() - 86400000) } })
              .sort({ requested: -1 })
              .toArray(),
            members: await users
              .find({ role: 'viewer' }, { projection: { fullName: 1, position: 1, rights: 1, active: 1 } })
              .toArray(),
          }
        : {}),
    })
  })
  app.post('/api/security', async (req, res) => {
    const u = req.user,
      b = req.body
    await limit(db, 'security', u._id, 14)
    if (b.action === 'revoke') {
      await sessions.deleteOne({ _id: clean(b.id, 80, true), name: u._id })
      return res.json({ ok: true })
    }
    check(await verify(u, b.current), 'Confirm your current password.', 403)
    if (b.action === 'setup') {
      check(!u.totp)
      const t = otp(u._id)
      await sessions.updateOne(
        { _id: req.sessionId },
        { $set: { draft: t.secret.base32, draftAt: new Date() } }
      )
      return res.json({ qr: await QRCode.toDataURL(t.toString()) })
    }
    if (b.action === 'enable' || b.action === 'disable') {
      const enabling = b.action === 'enable',
        s = await sessions.findOne({ _id: req.sessionId })
      if (enabling)
        check(s?.draftAt && Date.now() - s.draftAt < 600000, 'Setup expired. Generate a new QR code.', 409)
      const key = enabling ? s?.draft : u.totp
      check(
        key &&
          !!u.totp !== enabling &&
          otp(u._id, key).validate({ token: clean(b.code, 6, true), window: 1 }) !== null,
        'Invalid authenticator code.'
      )
      const result = await users.updateOne(
        { _id: u._id, version: u.version },
        { $set: { totp: enabling ? key : null, version: random() }, $unset: { otpStep: '', resetHash: '' } }
      )
      check(result.modifiedCount, 'Log in again.', 409)
      await sessions.deleteMany({ name: u._id })
      return res.json({ logout: true })
    }
    check(u.role === 'admin', 'Administrator only.', 403)
    const name = userName(b.name)
    const account = await users.findOne({ _id: name, role: 'viewer', active: true })
    check(account, 'Select an active member.')
    if (b.action === 'reset') {
      const token = random(16)
      const issued = await users.updateOne(
        { _id: name, role: 'viewer', version: account.version, active: true },
        {
          $set: { resetHash: digest(token), expires: new Date(Date.now() + 900000) },
          $unset: { emailReset: '', resetTicket: '' },
        }
      )
      check(issued.modifiedCount, 'Account changed. Check the member again.', 409)
      await db.collection('recovery').deleteOne({ _id: name })
      return res.json({ token })
    }
    check(
      b.action === 'role' &&
        Object.hasOwn(roles, b.position) &&
        Array.isArray(b.rights) &&
        b.rights.every((k) => grants.includes(k))
    )
    const changed = await users.updateOne(
      { _id: name, version: account.version, active: true },
      {
        $set: {
          rights: b.rights,
          ...(!b.rights.includes('collect') ? { allowCash: false } : {}),
          position: b.position,
          version: random(),
        },
        $unset: { resetHash: '' },
      }
    )
    check(changed.modifiedCount, 'Account changed. Try again.', 409)
    await sessions.deleteMany({ name })
    res.json({ ok: true })
  })
  app.get('/api/audit', async (req, res) => {
    check(can(req.user, 'audit'), 'Audit permission required.', 403)
    res.json(await journal.find().sort({ at: -1 }).limit(500).toArray())
  })
}
export function delegated(req, res, next) {
  const u = req.user
  if (!u || u.role === 'admin' || !u.rights?.length) return next()
  const p = req.path,
    get = req.method === 'GET'
  const allowed =
    (get && p === '/staff' && ['reports', 'rentals', 'ledger'].some((k) => can(u, k))) ||
    (get && can(u, 'ledger') && (p === '/entries' || (get && /^\/entries\/[^/]+\/pdf$/.test(p)))) ||
    (can(u, 'reports') && get && ['/export', '/staff/report/pdf', '/entries'].includes(p)) ||
    (can(u, 'rentals') &&
      ((p === '/rentals' && (get || req.body?.action !== 'pay')) || (get && p === '/users'))) ||
    (can(u, 'review') && get && (p === '/confirmations' || p.startsWith('/proof/'))) ||
    (can(u, 'houses') && p === '/community' && (get || ['house', 'bill'].includes(req.body?.action))) ||
    (can(u, 'community') && p === '/community' && req.body?.action === 'content')
  if (allowed) req.user = { ...u, role: 'admin', delegated: true }
  next()
}
