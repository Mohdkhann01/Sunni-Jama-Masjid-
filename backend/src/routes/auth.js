import { checkCode } from '../services/access.js'
import { check, clean, userName } from '../domain/accounts.js'
import { credentials, digest, random, safeUser, verify } from '../utils/auth.js'
import { requireAdmin } from '../middleware/security.js'
import { limit } from '../middleware/rateLimit.js'
const oneHour = 3600000

export function authRoutes(app, db, { cookie, options }) {
  const users = db.collection('users'),
    sessions = db.collection('sessions')
  let busy = 0
  async function checkPassword(u, p) {
    check(busy < 2, 'Please wait and try again.', 429)
    busy++
    try {
      return await verify(u, p)
    } finally {
      busy--
    }
  }
  async function signIn(req, res, u) {
    const name = u._id
    if (req.sessionId) await sessions.deleteOne({ _id: req.sessionId })
    const journal = db.collection('journal')
    const previous = await journal.findOne(
      { actor: name, path: '/login', status: 200 },
      { sort: { at: -1 }, projection: { at: 1 } }
    )
    const since = new Date(Math.max(Date.now() - 86400000, previous?.at?.getTime() || 0))
    const failed = await journal.countDocuments({
      actor: name,
      path: '/login',
      status: 401,
      at: { $gt: since },
    })
    const token = random()
    await sessions.insertOne({
      _id: digest(token),
      created: new Date(),
      device: (req.get('user-agent') || '').slice(0, 120),
      name,
      version: u.version,
      expireAt: new Date(Date.now() + 8 * oneHour),
    })
    res
      .cookie(cookie, token, { ...options, maxAge: 8 * oneHour })
      .json({ ...safeUser(u), lastLogin: previous?.at || null, failed })
  }
  app.post('/api/register', async (req, res) => {
    check(!req.user, 'Sign out first.', 403)
    await limit(db, 'register', req.ip, 8)
    const phone = clean(req.body.phone, 10, true, 'Mobile number')
    check(/^[6-9][0-9]{9}$/.test(phone), 'Enter a 10-digit Indian mobile number.')
    const fullName = clean(req.body.fullName, 80, true, 'Full name')
    check(/\p{L}/u.test(fullName), 'Enter your name.')
    check(busy < 2, 'Please wait and try again.', 429)
    busy++
    let c
    try {
      c = await credentials(req.body.password)
    } finally {
      busy--
    }
    const u = { _id: phone, fullName, role: 'viewer', active: true, registeredAt: new Date(), ...c }
    try {
      await users.insertOne(u)
    } catch (err) {
      check(err.code !== 11000, 'This number is unavailable. Sign in or contact the committee.', 409)
      throw err
    }
    await signIn(req, res, u)
  })
  app.post('/api/login', async (req, res) => {
    await limit(db, 'login', req.ip, 15)
    const name = userName(req.body.name)
    await limit(db, 'login-user', name, 12)
    const u = await users.findOne({ _id: name })
    check((await checkPassword(u, req.body.password)) && u?.active, 'Username or password is incorrect.', 401)
    await checkCode(db, u, req.body.code)
    await signIn(req, res, u)
  })
  app.post('/api/logout', async (req, res) => {
    if (req.sessionId) await sessions.deleteOne({ _id: req.sessionId })
    res.clearCookie(cookie, options).json({ ok: true })
  })
  app.post(
    '/api/password',
    (req, res, next) => {
      check(req.user, 'Login required', 401)
      next()
    },
    async (req, res) => {
      await limit(db, 'password', req.user._id, 6)
      check(await checkPassword(req.user, req.body.current), 'Current password is incorrect.', 403)
      const changes = await credentials(req.body.password)
      const changed = await users.updateOne(
        { _id: req.user._id, version: req.user.version },
        {
          $set: changes,
          $unset: { resetHash: '', expires: '', emailReset: '', emailDraft: '', resetTicket: '' },
        }
      )
      check(changed.modifiedCount, 'Account changed. Sign in again.', 409)
      await sessions.deleteMany({ name: req.user._id })
      await db.collection('recovery').deleteOne({ _id: req.user._id })
      void app.locals.mail.send(req.user.verifiedEmail, 'changed')
      res.clearCookie(cookie, options).json({ ok: true })
    }
  )
  app.get(
    '/api/users',
    (req, res, next) => (req.user?.rights?.includes('rentals') ? next() : requireAdmin(req, res, next)),
    async (_req, res) =>
      res.json((await users.find({}).toArray()).map((u) => ({ ...safeUser(u), fullName: u.fullName || '' })))
  )
  app.post('/api/users', requireAdmin, async (req, res) => {
    await limit(db, 'manage', req.user._id, 15)
    const name = userName(req.body.name)
    if (typeof req.body.active === 'boolean') {
      const result = await users.updateOne(
        { _id: name, role: 'viewer' },
        {
          $set: { active: req.body.active, version: random(16) },
          $unset: { resetHash: '', expires: '', emailReset: '', emailDraft: '', resetTicket: '' },
        }
      )
      check(result.matchedCount, 'Unknown viewer account.', 404)
      await sessions.deleteMany({ name })
    } else {
      const c = await credentials(req.body.password)
      await users.insertOne({ _id: name, role: 'viewer', active: true, ...c })
    }
    res.json({ ok: true })
  })
}
