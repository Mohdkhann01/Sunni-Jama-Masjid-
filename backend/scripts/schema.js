import 'dotenv/config'
import { openDb, dbError } from '../src/db/connection.js'
import { audit, applySchema } from '../src/db/schema.js'
let client
try {
  const connection = await openDb(process.env.MONGODB_URI, process.env.DB_NAME, { initialize: false })
  client = connection.client
  const db = connection.db
  if (!(await db.collection('config').findOne({ _id: 'settings' })))
    throw Error('Missing project settings. Check DB_NAME.')
  const report = await audit(db)
  console.log('Schema findings by category (counts only)')
  console.table(report)
  if (Object.values(report).some(Boolean)) process.exitCode = 2
  else if (process.argv.includes('--apply')) {
    await applySchema(db)
    console.log('Database rules applied.')
  }
} catch (e) {
  console.error(/^(Missing project|Existing custom|Review db:)/.test(e.message) ? e.message : dbError(e))
  process.exitCode = 1
} finally {
  await client?.close()
}
