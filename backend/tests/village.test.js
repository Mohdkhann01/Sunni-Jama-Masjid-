import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { MongoClient } from 'mongodb'
import { createApp } from '../src/app.js'
import { ensure } from '../src/db/connection.js'
import { credentials, random } from '../src/utils/auth.js'
import { otp } from '../src/services/access.js'
import { localTime, defaults } from '../src/domain/accounts.js'
import { randomUUID } from 'node:crypto'
const uri = process.env.TEST_MONGODB_URI
test('Village governance', { skip: !uri }, async (t) => {
  const client = await MongoClient.connect(uri)
  const db = client.db('sjm_village_' + random(6))
  t.after(async () => {
    await db.dropDatabase()
    await client.close()
  })
  await ensure(db)
  await (await import('../src/db/schema.js')).applySchema(db)
  const origin = 'http://localhost:5000',
    password = random(20),
    today = localTime().slice(0, 10),
    month = today.slice(0, 7)
  await db
    .collection('config')
    .replaceOne(
      { _id: 'settings' },
      { _id: 'settings', ...defaults, takeDonations: true, masjidUpi: 'masjid@test' }
    )
  const app = createApp(db, { APP_URL: origin, NODE_ENV: 'development' })
  const users = db.collection('users')
  const post = (a, path, body) =>
    a
      .post('/api/' + path)
      .set('origin', origin)
      .set('x-sjm', '1')
      .send(body)
  const act = (a, action, body = {}) =>
    post(a, 'village', { action, current: password, fund: 'masjid', ...body })
  const get = async (a, fund = 'masjid') =>
    (await a.get('/api/village?fund=' + fund + '&month=' + month).expect(200)).body
  async function seed(name, role = 'viewer') {
    const a = request.agent(app)
    await users.insertOne({ _id: name, role, active: true, ...(await credentials(password)) })
    await post(a, 'login', { name, password }).expect(200)
    return a
  }
  const root = await seed('admin', 'admin'),
    member = await seed('member'),
    other = await seed('other')
  const house = { number: 'A-12', head: 'House test', members: '4', masjidRate: '120', ward: 'North' }
  await t.test('Register before signup, import, link and confirm UPI', async () => {
    await act(member, 'house', house).expect(403)
    await act(root, 'house', house).expect(200)
    await act(root, 'house', { ...house, number: 'a-12' }).expect(409)
    await act(root, 'import', { rows: [{ ...house, number: 'A-13' }] }).expect(200)
    assert.equal((await act(root, 'issue', { month }).expect(200)).body.count, 2)
    assert.equal((await act(root, 'issue', { month }).expect(200)).body.count, 0)
    const d = await get(root),
      owner = d.homes[0].owner
    assert.equal(d.expected, 24000)
    const dashboard = (await root.get('/api/today').expect(200)).body
    assert.deepEqual(
      dashboard.collections.find((r) => r.fund === 'masjid'),
      { fund: 'masjid', count: 2, amount: 24000 }
    )
    await other.get('/api/today').expect(403)
    assert.equal((await get(other)).homes, undefined)
    await act(root, 'link', { owner, login: 'member' }).expect(200)
    const bills = (await member.get('/api/community')).body.bills
    assert.equal(bills.length, 1)
    assert.equal((await member.get('/api/alerts')).body.filter((r) => r.href === '/pay.html#bills').length, 1)
    assert.equal((await other.get('/api/alerts')).body.filter((r) => r.href === '/pay.html#bills').length, 0)
    const claim = {
      party: 'Family',
      fund: 'masjid',
      amount: '50',
      phone: '9000000000',
      purpose: 'Other',
      dueId: bills[0]._id,
      receiver: 'masjid@test',
      utr: '123456789114',
    }
    await post(other, 'upi/quote', claim).expect(403)
    await post(member, 'upi/submit', claim).expect(200)
    await act(root, 'link', { owner, login: '' }).expect(409)
    const row = await db.collection('confirmations').findOne({})
    await post(root, 'confirmations/' + row._id, { decision: 'confirm', _confirm: password }).expect(200)
    assert.equal((await get(root)).remaining, 19000)
  })
  await t.test('Scoped membership and public privacy', async () => {
    await act(root, 'committee', {
      name: 'Team',
      designation: 'Fund admin',
      login: 'member',
      start: today,
      end: '2099-12-31',
      publish: true,
      mobile: '9000000000',
      rights: [],
    }).expect(200)
    assert.equal((await get(member)).manage, true)
    assert.equal((await get(member, 'madrasa')).manage, false)
    const seat = (await other.get('/api/showcase')).body.find((r) => r.name === 'Team')
    assert.ok(seat && !seat.mobile && !seat.login && !seat.rights)
    const meeting = { name: 'Budget', date: today, time: '10:30', agenda: 'Budget discussion' }
    const meetingId = (await act(member, 'meeting', meeting).expect(200)).body.id
    for (const key of ['period=' + month, 'id=' + meetingId, 'id=' + seat._id]) {
      const route = '/api/village/pdf?fund=masjid&' + key
      await member.get(route).expect(200).expect('Content-Type', /pdf/)
      await other.get(route).expect(403)
    }
    await act(member, 'meeting', { ...meeting, fund: 'madrasa' }).expect(403)
    await act(member, 'transfer', { to: 'other' }).expect(403)
  })
  await t.test('Expense control and approval before posting', async () => {
    await act(root, 'policy', { limit: '100' }).expect(200)
    const { id } = (
      await act(root, 'expense', { name: 'Utility', purpose: 'Water', amount: '140', date: today }).expect(
        200
      )
    ).body
    await act(root, 'approve', { id }).expect(403)
    await act(root, 'pay', { id, mode: 'Cash' }).expect(409)
    await act(member, 'approve', { id }).expect(200)
    await act(root, 'pay', { id, mode: 'Cash' }).expect(200)
    await act(root, 'pay', { id, mode: 'Cash' }).expect(409)
    assert.equal(await db.collection('entries').countDocuments({ villageExpense: id }), 1)
    await act(root, 'close', { year: 2021 }).expect(200)
    assert.equal((await get(root)).policy.closedBefore, '2022-04-01')
  })
  await t.test('Finance workspace excludes legacy academic records and blocks new ones', async () => {
    const removed = ['attendance', 'exams', 'classes', 'teachers']
    await db.collection('registers').insertMany(removed.map((kind) => ({ kind, deleted: false })))
    for (const kind of removed) await post(root, 'record', { kind, values: {} }).expect(403)
    const tools = (await root.get('/api/tools').expect(200)).body
    assert.ok(removed.every((k) => !tools.schema[k] && !tools.rows.some((row) => row.kind === k)))
    assert.deepEqual(
      tools.schema.students.fields.map((f) => f.key),
      ['name', 'admission', 'parent']
    )
    await db.collection('village').insertOne({ kind: 'attendance', fund: 'masjid' })
    assert.ok(!(await get(root)).rows.some((r) => r.kind === 'attendance'))
  })
  await t.test('Salary advance without attendance', async () => {
    const { id: staff } = (
      await act(root, 'staff', { name: 'Staff', salary: '500', position: 'Teacher', start: today }).expect(
        200
      )
    ).body
    await act(root, 'attendance', { staff, date: today, status: 'Present' }).expect(400)
    const salary = {
      staff,
      month,
      name: 'Staff',
      date: today,
      purpose: 'Advance',
      amount: '50',
      advance: true,
    }
    const { id } = (await act(root, 'expense', salary).expect(200)).body
    await act(root, 'pay', { id, mode: 'Cash' }).expect(200)
    await act(root, 'expense', { ...salary, amount: '451' }).expect(400)
  })
  await t.test('Only explicitly enabled collectors may receipt assigned homes', async () => {
    const h = (await get(root)).homes[1]
    await users.updateOne({ _id: 'other' }, { $set: { rights: ['collect'] } })
    await post(root, 'field', { action: 'assign', owner: h.owner, collector: 'other' }).expect(200)
    const b = {
      action: 'cash',
      amount: '20',
      id: h.owner + ':masjid:' + month,
      party: 'Resident',
      requestId: randomUUID(),
    }
    await post(other, 'field', b).expect(403)
    await act(root, 'collector', { to: 'other', enable: true }).expect(200)
    await post(other, 'login', { name: 'other', password }).expect(200)
    await post(other, 'field', b).expect(200)
    await post(other, 'field', {
      ...b,
      id: (await get(root)).homes[0].owner + ':masjid:' + month,
      requestId: randomUUID(),
    }).expect(403)
  })
  await t.test('MFA transfer and session revocation', async () => {
    await act(root, 'transfer', { to: 'member' }).expect(400)
    const secret = otp('admin')
    await users.updateOne({ _id: 'admin' }, { $set: { totp: secret.secret.base32 } })
    await users.updateOne({ _id: 'member' }, { $set: { totp: otp('member').secret.base32 } })
    const hello = await db.admin().command({ hello: 1 })
    const enabled = !!(hello.setName || hello.msg === 'isdbgrid')
    await act(root, 'transfer', { to: 'member', code: secret.generate() }).expect(enabled ? 200 : 409)
    assert.equal(await users.countDocuments({ role: 'admin' }), 1)
    if (enabled) {
      assert.equal((await users.findOne({ role: 'admin' }))._id, 'member')
      await root.get('/api/session').expect(401)
      await member.get('/api/session').expect(401)
    }
  })
})
