import { check, clean, userName } from '../domain/accounts.js'
import { digest, random, verify, hmac } from '../utils/auth.js'
import { limit } from '../middleware/rateLimit.js'
const ttl = 15 * 60000
export function mailService(cfg, fetcher) {
  const secret = cfg.MAIL_RELAY_SECRET || ''
  const enabled = secret.length >= 32 && /^https:\/\/[a-z0-9.-]+\/?$/i.test(cfg.APP_URL || '')
  async function send(to, kind, code = '') {
    if (!enabled || !to) return false
    const at = Date.now()
    try {
      const response = await fetcher(new URL('/api/sjm-mail', cfg.APP_URL).href, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(22000),
        headers: {
          'Content-Type': 'application/json',
          'X-SJM-Mail': hmac(secret, JSON.stringify([to, kind, code, at])),
        },
        body: JSON.stringify({ to, kind, code, at }),
      })
      if (response.ok && (await response.json()).sent === true) return true
    } catch {
      /* No credentials, addresses or codes in logs. */
    }
    console.error('Email delivery failed. Check Vercel mail configuration.')
    return false
  }
  return { enabled, send }
}
export function mailRoutes(app, db, mail) {
  const users = db.collection('users')
  app.post('/api/email', async (req, res) => {
    const u = req.user,
      b = req.body
    check(u, 'Sign in first.', 401)
    check(mail.enabled, 'Email delivery is not configured.', 503)
    await limit(db, 'email-confirm', u._id, 8)
    const filter = { _id: u._id, version: u.version, active: true }
    if (b.action === 'verify') {
      const code = clean(b.token, 64, true)
      const result = await users.updateOne(
        {
          ...filter,
          'emailDraft.version': u.version,
          'emailDraft.hash': digest(code),
          'emailDraft.expires': { $gt: new Date() },
        },
        {
          $set: { verifiedEmail: u.emailDraft?.to || '' },
          $unset: { emailDraft: '', resetHash: '', expires: '', emailReset: '', resetTicket: '' },
        }
      )
      check(result.modifiedCount, 'Invalid or expired verification code.', 400)
      return res.json({ ok: true })
    }
    check(b.action === 'send', 'Invalid action.')
    await limit(db, 'bind-mail', u._id, 3, 3600000)
    check(await verify(u, b.current), 'Confirm your current password.', 403)
    const to = clean(b.email, 150, true).toLowerCase()
    check(/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(to), 'Enter a valid email address.')
    await limit(db, 'mail-destination', to, 5, 3600000)
    const code = random(16)
    check(
      await mail.send(to, 'verify', code),
      'Unable to send email. Check your address and the server mail settings.',
      503
    )
    const r = await users.updateOne(filter, {
      $set: {
        emailDraft: { to, hash: digest(code), expires: new Date(Date.now() + ttl), version: u.version },
      },
    })
    check(r.matchedCount, 'Please sign in again.', 409)
    res.json({ ok: true })
  })
  app.post('/api/email-reset', async (req, res) => {
    check(mail.enabled, 'Email delivery is not configured. Use committee recovery.', 503)
    await limit(db, 'request-mail-ip', req.ip, 6)
    const name = userName(req.body.name)
    await limit(db, 'request-mail-user', name, 3, 3600000)
    res.json({ ok: true })
    // Always return the same response before contacting the provider.
    try {
      const resetTicket = random(16)
      const user = await users.findOneAndUpdate(
        { _id: name, active: true, verifiedEmail: { $type: 'string', $ne: '' } },
        { $set: { resetTicket } },
        { returnDocument: 'after' }
      )
      if (!user?.verifiedEmail) return
      const code = random(16)
      if (await mail.send(user.verifiedEmail, 'reset', code))
        await users.updateOne(
          { _id: name, version: user.version, active: true, verifiedEmail: user.verifiedEmail, resetTicket },
          {
            $unset: { resetHash: '', expires: '', resetTicket: '' },
            $set: {
              emailReset: { hash: digest(code), version: user.version, expires: new Date(Date.now() + ttl) },
            },
          }
        )
    } catch {
      console.error('Recovery mail unavailable.')
    }
  })
}
