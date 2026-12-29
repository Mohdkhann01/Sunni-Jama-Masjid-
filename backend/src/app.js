import { village } from './services/village.js'
import { mailService, mailRoutes } from './services/mail.js'
import { outreach } from './services/outreach.js'
import { books } from './services/books.js'
import { registers } from './services/registers.js'
import { access, privateAccess, delegated } from './services/access.js'
import { confirmations } from './routes/confirmations.js'
import { community } from './routes/community.js'
import express from 'express'
import { fileURLToPath } from 'node:url'
import { configureHTTP, attachSession, requireAdmin } from './middleware/security.js'
import { authRoutes } from './routes/auth.js'
import { accountRoutes } from './routes/accounts.js'
import { ledgerRoutes, receiptPDF } from './routes/ledger.js'
import { rentalRoutes } from './routes/rentals.js'
import { reportRoutes } from './routes/reports.js'
import { payments } from './services/payments.js'

export function createApp(db, cfg, fetcher = fetch) {
  const app = express()
  app.locals.db = db
  const pay = payments(db, cfg, fetcher)
  const http = configureHTTP(app, cfg)
  app.get('/api/health', async (_req, res) => {
    await db.command({ ping: 1 })
    res.json({ ok: true })
  })
  // Parse the webhook's exact bytes before Express decodes any JSON.
  app.post('/api/payments/webhook', express.raw({ type: 'application/json', limit: '256kb' }), pay.webhook)

  attachSession(app, db, cfg, http)
  const mail = mailService(cfg, fetcher)
  app.locals.mail = mail
  access(app, db)
  mailRoutes(app, db, mail)
  authRoutes(app, db, http)
  app.use('/api', (req, res, next) => {
    if (
      req.user ||
      ['/upi/quote', '/upi/submit', '/upi/status'].includes(req.path) ||
      ['/showcase', '/verify', '/public', '/payments/verify', '/payments/receipt'].includes(req.path) ||
      req.path.startsWith('/copy/')
    )
      return next()
    res.status(401).json({ error: 'Please log in.' })
  })
  app.get('/api/session', (req, res) => res.json({ name: req.user._id }))
  app.locals.reconcile = pay.reconcile
  app.get('/api/payments/history', pay.history)
  app.post('/api/payments/history', pay.history)
  app.get('/api/gateway-status', requireAdmin, pay.status)
  app.post('/api/gateway-check', requireAdmin, pay.probe)
  privateAccess(app, db)
  village(app, db, cfg)
  outreach(app, db)
  books(app, db)
  registers(app, db)
  app.use('/api', delegated)
  confirmations(app, db)
  community(app, db, cfg)
  accountRoutes(app, db, cfg)
  ledgerRoutes(app, db, cfg, fetcher)
  app.locals.recoverRentals = rentalRoutes(app, db, cfg, fetcher)
  reportRoutes(app, db, cfg)
  app.post('/api/payments/order', pay.create)
  app.post('/api/payments/verify', pay.verify)
  app.post('/api/payments/receipt', pay.receipt, receiptPDF(cfg))
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }))

  // Building the sibling React project also enables same-origin HTML hosting.
  // Until then, this process serves the API independently.
  app.use(
    express.static(fileURLToPath(new URL('../../frontend/dist', import.meta.url)), {
      index: 'index.html',
      extensions: ['html'],
    })
  )
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err.expose && err.status >= 400 && err.status <= 599)
      return res.status(err.status).json({ error: err.type ? 'Invalid request.' : err.message })
    if (err.code === 11000) return res.status(409).json({ error: 'This record already exists.' })
    if (err instanceof SyntaxError) return res.status(400).json({ error: 'Invalid request.' })
    console.error('Request failed', req.method, err.name, err.code || '')
    res.status(500).json({ error: 'Unable to complete the request. Check the ledger before retrying.' })
  })
  return app
}
