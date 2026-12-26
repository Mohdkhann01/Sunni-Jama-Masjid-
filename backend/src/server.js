import 'dotenv/config'
import { archiveMonths } from './services/monthly.js'
import { openDb, dbError } from './db/connection.js'
import { createApp } from './app.js'
import { queuePdf } from './services/whatsapp.js'
const cfg = { ...process.env }

if (cfg.RENDER === 'true' || cfg.RENDER_EXTERNAL_URL) {
  cfg.APP_URL = 'https://sunni-jama-masjid-navy.vercel.app' ||
    ('https://' + cfg.RENDER_EXTERNAL_HOSTNAME)
  cfg.HOST = '0.0.0.0'
  cfg.NODE_ENV = 'production'
  cfg.TRUST_PROXY_HOPS = '1'
}
let client
try {
  const conn = await openDb(cfg.MONGODB_URI, cfg.DB_NAME)
  client = conn.client
  const db = conn.db
  if (!(await db.collection('users').findOne({ role: 'admin', active: true })))
    throw new Error('Run npm run setup to create the first administrator.')
  if (cfg.RENDER === 'true' || cfg.RENDER_EXTERNAL_URL) {
    cfg.APP_URL = 'https://sunni-jama-masjid-navy.vercel.app'
    cfg.HOST = '0.0.0.0'
}

const app = createApp(db, cfg)
  const port = Number(cfg.PORT || 5000)
  const server = app.listen(port, cfg.HOST || '127.0.0.1', () =>
    console.log('Sunni Jama Masjid accounts Ã¢â‚¬Â¢ ' + (cfg.APP_URL || 'http://localhost:5000'))
  )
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
      await archiveMonths(db, cfg)
    } catch {
      console.error('Unable to archive statements. Will retry in one hour.')
    } finally {
      archiving = false
    }
  }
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
  console.error(dbError(e))
  process.exitCode = 1
}
