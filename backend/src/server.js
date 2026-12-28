import { backup } from './services/books.js'
import { schedule } from './services/registers.js'
import 'dotenv/config'
import { archiveMonths } from './services/monthly.js'
import { openDb, dbError } from './db/connection.js'
import { createApp } from './app.js'
import { queuePdf } from './services/whatsapp.js'
const cfg = { ...process.env }
let stage = 'environment'
function publicOrigin(raw) {
  try {
    const u = new URL(raw)
    if (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      u.pathname === '/' &&
      !u.search &&
      !u.hash &&
      !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
    )
      return u.origin
  } catch {
    /* Missing or malformed URL */
  }
}
// Direct UPI deployment. Ignore obsolete gateway credentials even on upgraded hosts.
for (const key of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']) delete cfg[key]
let client
try {
  if (cfg.RENDER === 'true' || cfg.RENDER_EXTERNAL_URL || cfg.RENDER_EXTERNAL_HOSTNAME) {
    const hostname = cfg.RENDER_EXTERNAL_HOSTNAME
    cfg.APP_URL =
      publicOrigin(cfg.FRONTEND_URL) ||
      publicOrigin(cfg.APP_URL) ||
      (hostname === 'sunni-jama-masjid-1.onrender.com' && 'https://sunni-jama-masjid-navy.vercel.app') ||
      publicOrigin(cfg.RENDER_EXTERNAL_URL) ||
      (hostname && publicOrigin('https://' + hostname))
    if (!cfg.APP_URL) throw Error('APP_URL requires the public HTTPS origin. Check RENDER_EXTERNAL_URL.')
    cfg.HOST = '0.0.0.0'
    cfg.NODE_ENV = 'production'
    cfg.TRUST_PROXY_HOPS ||= '1'
  }
  const port = Number(cfg.PORT || 5000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT.')
  stage = 'MongoDB connection and indexes'
  const conn = await openDb(cfg.MONGODB_URI, cfg.DB_NAME)
  client = conn.client
  const db = conn.db
  stage = 'administrator lookup'
  if (!(await db.collection('users').findOne({ role: 'admin', active: true })))
    throw new Error('Run npm run setup to create the first administrator.')
  stage = 'HTTP and payment configuration'
  const app = createApp(db, cfg)
  stage = 'port binding'
  const server = app.listen(port, cfg.HOST || '127.0.0.1', () =>
    console.log('Sunni Jama Masjid accounts • ' + (cfg.APP_URL || 'http://localhost:5000'))
  )
  server.once('error', (error) => {
    console.error('Port binding failed:', error.code || 'unknown', port)
    process.exit(1)
  })
  async function resume() {
    await app.locals.recoverRentals()
    for await (const entry of db
      .collection('entries')
      .find({ delivery: 'queued', consent: true, status: 'posted' })
      .limit(10))
      queuePdf(db, entry, cfg)
  }
  let archiving = false
  async function archive() {
    if (archiving) return
    archiving = true
    try {
      await schedule(db)
      await backup(db, cfg).catch(() => console.error('Backup failed. Check private BACKUP_DIR.'))
      await archiveMonths(db, cfg)
    } catch {
      console.error('Unable to archive statements. Will retry in one hour.')
    } finally {
      archiving = false
    }
  }
  let syncing = false
  async function syncOrders() {
    if (syncing) return
    syncing = true
    try {
      await app.locals.reconcile()
    } catch {
      console.error('Payment check failed. Will retry.')
    } finally {
      syncing = false
    }
  }
  syncOrders()
  const syncTimer = setInterval(syncOrders, 3600000)
  syncTimer.unref()
  archive()
  const monthlyTimer = setInterval(archive, 3600000)
  const timer = setInterval(
    () => resume().catch(() => console.error('Could not check queued receipts.')),
    60000
  )
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => {
      clearInterval(timer)
      clearInterval(monthlyTimer)
      server.close(async () => {
        await client.close()
      })
    })
} catch (e) {
  if (client) await client.close()
  console.error(
    'Startup failed during ' + stage + ':',
    stage === 'environment' || /^Test keys require|^Live keys require/.test(e.message)
      ? e.message
      : dbError(e)
  )
  process.exitCode = 1
}
