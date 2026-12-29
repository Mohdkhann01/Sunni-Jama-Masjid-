import test from 'node:test'
import assert from 'node:assert/strict'
import { MongoClient } from 'mongodb'
import { randomUUID } from 'node:crypto'
import { ensure } from '../src/db/connection.js'
import { audit, applySchema } from '../src/db/schema.js'

test(
  'Database audit is read-only, strict rules reject bad amounts and duplicate dues',
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    const client = await MongoClient.connect(process.env.TEST_MONGODB_URI)
    const db = client.db('audit_' + randomUUID())
    t.after(async () => {
      await db.dropDatabase()
      await client.close()
    })
    await ensure(db)
    const dues = db.collection('dues')
    const home = { owner: 'test', label: 'Test', active: true }
    const bill = { owner: home.owner, fund: 'masjid', month: '2026-01', amount: 12000 }
    await dues.insertMany([{ ...bill }, { ...bill }, { ...bill, amount: -2, month: 'invalid' }])
    const result = await audit(db)
    assert.equal(result.dues, 1)
    assert.equal(result.missingHomes, 3)
    assert.equal(result.duplicateBills, 1)
    await assert.rejects(applySchema(db), /Review/)
    assert.equal(await dues.countDocuments(), 3)
    await dues.deleteMany({})
    await applySchema(db)
    await applySchema(db)
    await db.collection('houses').insertOne(home)
    await dues.insertOne({ ...bill })
    await assert.rejects(dues.insertOne({ ...bill }), { code: 11000 })
    await dues.insertOne({ ...bill, fund: 'madrasa' })
    await assert.rejects(dues.updateOne({ owner: home.owner }, { $set: { amount: 1.5 } }), { code: 121 })
    await assert.rejects(db.collection('entries').insertOne({ paise: -10 }), { code: 121 })
    assert.ok(Object.values(await audit(db)).every((n) => !n))
  }
)
