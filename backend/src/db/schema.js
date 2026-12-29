import { isDeepStrictEqual } from 'node:util'

const text = { bsonType: 'string', minLength: 1 }
const amount = {
  bsonType: ['int', 'long', 'double'],
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
  multipleOf: 1,
}
const fund = { enum: ['masjid', 'madrasa'] }
const date = { bsonType: 'date' }
const specs = {
  entries: {
    id: text,
    key: text,
    fund,
    type: { enum: ['income', 'expense'] },
    status: { enum: ['posted', 'void'] },
    paise: amount,
    when: text,
  },
  dues: { owner: text, fund, month: { bsonType: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' }, amount },
  users: {
    _id: text,
    role: { enum: ['admin', 'viewer'] },
    active: { bsonType: 'bool' },
    version: text,
    salt: text,
    hash: text,
  },
  sessions: { name: text, version: text, expireAt: date },
  houses: { owner: text, label: text, active: { bsonType: 'bool' } },
}
export const validators = Object.fromEntries(
  Object.entries(specs).map(([name, properties]) => [
    name,
    { $jsonSchema: { bsonType: 'object', required: Object.keys(properties), properties } },
  ])
)
export async function audit(db) {
  const result = {}
  for (const [name, validator] of Object.entries(validators)) {
    result[name] = await db.collection(name).countDocuments({ $nor: [validator] })
  }
  const duplicates = await db
    .collection('dues')
    .aggregate(
      [
        { $group: { _id: { owner: '$owner', fund: '$fund', month: '$month' }, n: { $sum: 1 } } },
        { $match: { n: { $gt: 1 } } },
        { $count: 'n' },
      ],
      { allowDiskUse: true }
    )
    .toArray()
  result.duplicateBills = duplicates[0]?.n || 0
  result.missingHomes =
    (
      await db
        .collection('dues')
        .aggregate([
          { $lookup: { from: 'houses', localField: 'owner', foreignField: 'owner', as: 'home' } },
          { $match: { 'home.0': { $exists: false } } },
          { $count: 'n' },
        ])
        .toArray()
    )[0]?.n || 0
  return result
}
// Explicit maintenance operation only. Never silently replace a site's custom rules.
export async function applySchema(db) {
  const existing = await db.listCollections().toArray()
  for (const [name, validator] of Object.entries(validators)) {
    const prior = existing.find((x) => x.name === name)?.options?.validator
    if (prior && Object.keys(prior).length && !isDeepStrictEqual(prior, validator))
      throw Error('Existing custom validator on ' + name)
  }
  const result = await audit(db)
  if (Object.values(result).some(Boolean)) throw Error('Review db:audit findings before applying validators.')
  await db.collection('dues').createIndex({ owner: 1, fund: 1, month: 1 }, { unique: true })
  for (const [name, validator] of Object.entries(validators)) {
    const rules = { validator, validationAction: 'error', validationLevel: 'strict' }
    if (!existing.some((x) => x.name === name)) await db.createCollection(name, rules)
    else await db.command({ collMod: name, ...rules })
  }
}
