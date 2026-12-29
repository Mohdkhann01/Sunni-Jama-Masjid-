import dns from 'node:dns'
import { MongoClient } from 'mongodb'
import { defaults } from '../domain/accounts.js'
export async function openDb(uri, dbName, { initialize = true } = {}) {
  if (!uri || !/^mongodb(\+srv)?:\/\//.test(uri)) throw Error('Set MONGODB_URI first.')
  if (process.env.MONGODB_DNS_SERVERS && uri.startsWith('mongodb+srv://')) {
    dns.setServers(
      process.env.MONGODB_DNS_SERVERS.split(',')
        .map((x) => x.trim())
        .filter(Boolean)
    )
  }
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 12000,
    connectTimeoutMS: 12000,
    maxPoolSize: 25,
  })
  try {
    await client.connect()
    const db = client.db(dbName || undefined)
    if (['admin', 'config', 'local', 'test'].includes(db.databaseName))
      throw Error('Choose a dedicated database in MONGODB_URI or DB_NAME.')
    if (initialize) await ensure(db)
    return { db, client }
  } catch (e) {
    await client.close()
    throw e
  }
}
export async function ensure(db) {
  // Remove obsolete household personal data on upgrade (idempotent).
  await db.collection('houses').updateMany({ father: { $exists: true } }, { $unset: { father: '' } })
  const entries = db.collection('entries')
  await Promise.all([
    db.collection('sessions').createIndex({ name: 1, expireAt: 1 }),
    db.collection('recovery').createIndex({ requested: 1 }, { expireAfterSeconds: 86400 }),
    db.collection('dues').createIndex({ fund: 1, month: 1, owner: 1 }),
    db.collection('houses').createIndex({ owner: 1 }),
    db.collection('registers').createIndex({ kind: 1, deleted: 1, updated: -1 }),
    db.collection('confirmations').createIndex({ payer: 1, state: 1, created: -1 }),
    db.collection('village').createIndex({ kind: 1, login: 1, fund: 1, active: 1 }),
    db.collection('confirmations').createIndex({ slot: 1 }, { unique: true, sparse: true }),
    ...['houseKey', 'linked', 'villageId'].map((key) =>
      db.collection('houses').createIndex({ [key]: 1 }, { unique: true, sparse: true })
    ),
    db.collection('village').createIndex({ slot: 1 }, { unique: true, sparse: true }),
    db.collection('village').createIndex({ fund: 1, kind: 1, updated: -1 }),
    db.collection('confirmations').createIndex({ reference: 1 }, { unique: true, sparse: true }),
    db.collection('registers').createIndex({ slot: 1 }, { unique: true, sparse: true }),
    db.collection('confirmations').createIndex({ tracking: 1 }, { unique: true, sparse: true }),
    entries.createIndex({ manualRefund: 1 }, { unique: true, sparse: true }),
    entries.createIndex({ dueId: 1, status: 1 }, { sparse: true }),
    entries.createIndex({ id: 1 }, { unique: true }),
    db
      .collection('houses')
      .createIndex(
        { labelKey: 1 },
        { unique: true, partialFilterExpression: { labelKey: { $type: 'string' }, active: true } }
      ),
    db.collection('orders').createIndex({ payer: 1, createdAt: -1 }),
    db.collection('orders').createIndex({ checkedAt: 1, createdAt: 1 }),
    db.collection('journal').createIndex({ actor: 1, at: -1 }),
    db.collection('dues').createIndex({ owner: 1, month: 1 }),
    entries.createIndex({ orderId: 1 }, { sparse: true }),
    entries.createIndex({ originalId: 1 }, { sparse: true }),
    entries.createIndex(
      { transferRef: 1 },
      { unique: true, partialFilterExpression: { transferRef: { $type: 'string' }, status: 'posted' } }
    ),
    entries.createIndex({ key: 1 }, { unique: true }),
    entries.createIndex({ rentalId: 1, status: 1 }, { sparse: true }),
    entries.createIndex({ itemId: 1 }, { sparse: true }),
    db
      .collection('inventory')
      .createIndex(
        { fund: 1, nameKey: 1 },
        { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } }
      ),
    db.collection('inventory').createIndex({ fund: 1, name: 1 }, { unique: true }),
    db.collection('inventory').createIndex({ 'loans.id': 1 }, { sparse: true, unique: true }),
    entries.createIndex({ status: 1, when: -1, fund: 1, type: 1 }),
    entries.createIndex({ fund: 1, type: 1, when: -1 }),
    entries.createIndex({ paymentId: 1 }, { unique: true, sparse: true }),
    ...['sessions', 'limits', 'orders'].map((name) =>
      db.collection(name).createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 })
    ),
    db.collection('config').updateOne({ _id: 'settings' }, { $setOnInsert: defaults }, { upsert: true }),
  ])
}
export async function settings(db) {
  const cfg = await db.collection('config').findOne({ _id: 'settings' })
  return Object.fromEntries(Object.keys(defaults).map((k) => [k, cfg[k] ?? defaults[k]]))
}

export function dbError(e) {
  const message = String(e?.message || '')
  if (/querySrv|queryTxt|ECONNREFUSED.*_mongodb|ENOTFOUND.*_mongodb/i.test(message))
    return 'Atlas DNS lookup failed. Check the cluster hostname, run npm run db:check, and try MONGODB_DNS_SERVERS=1.1.1.1,8.8.8.8 in backend/.env if your network permits public DNS. Alternatively use the standard non-SRV connection string supplied by Atlas.'
  if (/authentication failed|bad auth/i.test(message) || e?.code === 18)
    return 'MongoDB authentication failed. Check the database user, password, and URL encoding.'
  if (
    /server selection|ECONNREFUSED|ETIMEDOUT|TLS|SSL/i.test(message) ||
    e?.name === 'MongoServerSelectionError'
  )
    return 'MongoDB unreachable. For Atlas check Network Access, cluster status and firewall; for local MongoDB start its service. Run npm run db:check.'
  return e?.name === 'Error' &&
    /^(Set MONGODB_URI|Choose a dedicated|Run npm run setup|APP_URL|Invalid proxy)/.test(message)
    ? message
    : `Operation failed (${e?.name || 'Error'}${typeof e?.code === 'number' ? ', code ' + e.code : ''}). Check database permissions and configuration.`
}
