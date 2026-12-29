import express from 'express'
import helmet from 'helmet'
import { check } from '../domain/accounts.js'
import { sessionValid } from '../utils/session.js'
import { digest } from '../utils/auth.js'
import { razorReady, testMode } from '../services/payments.js'

export function configureHTTP(app, cfg) {
  const origin = new URL(cfg.APP_URL || 'http://localhost:5000')
  const secure = origin.protocol === 'https:'
  const allowedOrigins = new Set([origin.origin])
  for (const value of (cfg.ALLOWED_FRONTEND_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean)) {
    const alias = new URL(value)
    if (alias.protocol !== 'https:' || alias.origin !== value || alias.username || alias.password)
      throw Error('ALLOWED_FRONTEND_ORIGINS must contain exact HTTPS origins.')
    allowedOrigins.add(alias.origin)
  }
  if (
    !secure &&
    (cfg.NODE_ENV === 'production' ||
      (razorReady(cfg) && !testMode(cfg)) ||
      !['127.0.0.1', 'localhost'].includes(origin.hostname))
  )
    throw Error('APP_URL needs HTTPS outside localhost.')
  if (cfg.TRUST_PROXY_HOPS) {
    const hops = Number(cfg.TRUST_PROXY_HOPS)
    if (!Number.isInteger(hops) || hops < 0 || hops > 5) throw Error('Invalid proxy count.')
    app.set('trust proxy', hops)
  }
  const cookie = secure ? '__Host-sjm' : 'sjm'
  const options = { httpOnly: true, sameSite: 'strict', secure, path: '/' }
  app.disable('x-powered-by')
  app.set('query parser', 'simple')
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          objectSrc: ["'none'"],
          formAction: ["'self'"],
          baseUri: ["'none'"],
          frameAncestors: ["'none'"],
          frameSrc: ["'none'"],
          connectSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          upgradeInsecureRequests: secure ? [] : null,
        },
      },
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      strictTransportSecurity: secure ? undefined : false,
      referrerPolicy: { policy: 'no-referrer' },
    })
  )
  app.use((_req, res, next) => {
    res.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()')
    next()
  })
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store, max-age=0')
    next()
  })

  return { cookie, options, origin, secure, allowedOrigins }
}

export function attachSession(app, db, cfg, { cookie, origin, secure, allowedOrigins }) {
  const users = db.collection('users'),
    sessions = db.collection('sessions')
  app.use('/api', express.json({ limit: '1mb' }), async (req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method)) {
      const localDev =
        cfg.NODE_ENV === 'development' &&
        !secure &&
        ['http://127.0.0.1:5173', 'http://localhost:5173'].includes(req.get('origin'))
      check(
        (localDev ||
          allowedOrigins.has(req.get('origin')) ||
          (cfg.NODE_ENV === 'development' &&
            !secure &&
            ['localhost', '127.0.0.1'].includes(origin.hostname) &&
            [
              'http://localhost:' + (origin.port || '80'),
              'http://127.0.0.1:' + (origin.port || '80'),
            ].includes(req.get('origin')))) &&
          req.get('x-sjm') === '1' &&
          req.is('application/json'),
        'Request origin or type not accepted.',
        403
      )
      check(req.body && typeof req.body === 'object' && !Array.isArray(req.body))
      const pending = [[req.body, 0]]
      while (pending.length) {
        const [item, depth] = pending.pop()
        check(depth <= 12, 'Request nesting too deep.')
        for (const k of Object.keys(item)) {
          check(
            !k.startsWith('$') && !k.includes('.') && !['__proto__', 'constructor', 'prototype'].includes(k),
            'Invalid field name.'
          )
          if (item[k] && typeof item[k] === 'object') pending.push([item[k], depth + 1])
        }
      }
    }
    if (req.get('sec-fetch-site') === 'cross-site' && req.get('x-sjm-active'))
      check(false, 'Cross-site session activity rejected.', 403)
    const token = (req.get('Cookie') || '')
      .split(/;\s*/)
      .find((x) => x.startsWith(cookie + '='))
      ?.slice(cookie.length + 1)
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      req.sessionId = digest(token)
      const s = await sessions.findOne({ _id: req.sessionId, expireAt: { $gt: new Date() } })
      if (s) {
        const user = await users.findOne({ _id: s.name, active: true, version: s.version })
        const now = Date.now()
        if (sessionValid(s, user, req.get('user-agent') || '', now)) {
          req.user = user
          if ((req.path === '/session' || req.path === '/api/session') && req.get('x-sjm-active') === '1' &&
              req.get('sec-fetch-site') !== 'cross-site' && now - +s.lastActive >= 30000) {
            await sessions.updateOne({ _id: s._id, expireAt: { $gt: new Date(now) } },
              { $max: { lastActive: new Date(now) } })
          }
        } else {
          await sessions.deleteOne({ _id: s._id, lastActive: s.lastActive ?? null })
        }
      }
      if (!req.user) {
        res.set('X-SJM-Session', 'expired')
        res.clearCookie(cookie, { httpOnly: true, sameSite: 'strict', secure, path: '/' })
      }
    }
    next()
  })
}

export function requireAdmin(req, _res, next) {
  check(req.user, 'Please sign in.', 401)
  check(req.user.role === 'admin', 'Administrator access required.', 403)
  next()
}
