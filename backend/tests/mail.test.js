import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import request from 'supertest'
import { MongoClient } from 'mongodb'
import { createApp } from '../src/app.js'
import { ensure } from '../src/db/connection.js'
import { credentials, random, hmac } from '../src/utils/auth.js'
test(
  'Email binding, private reset, single use, expiry and login revocation',
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    const client = await MongoClient.connect(process.env.TEST_MONGODB_URI)
    const db = client.db('sjm_mail_' + random(10) + '_test')
    t.after(async () => {
      await db.dropDatabase()
      await client.close()
    })
    await ensure(db)
    const name = 'mail-user',
      password = random(18),
      email = 'private@example.org'
    const users = db.collection('users')
    await users.insertOne({ _id: name, active: true, role: 'viewer', ...(await credentials(password)) })
    const out = [],
      secret = random(),
      origin = 'http://localhost:5000'
    const app = createApp(db, { APP_URL: origin }, async () => {
      throw Error('Unexpected call')
    })
    const { mailService } = await import('../src/services/mail.js')
    const service = mailService(
      { APP_URL: 'https://example.org', MAIL_RELAY_SECRET: secret },
      async (url, opt) => {
        const b = JSON.parse(opt.body)
        assert.equal(url, 'https://example.org/api/sjm-mail')
        assert.equal(opt.headers['X-SJM-Mail'], hmac(secret, JSON.stringify([b.to, b.kind, b.code, b.at])))
        out.push(b)
        return Response.json({ sent: true })
      }
    )
    Object.assign(app.locals.mail, service)
    const agent = request.agent(app)
    const post = (path, data) =>
      agent
        .post('/api/' + path)
        .set('Origin', origin)
        .set('X-SJM', '1')
        .send(data)
    await post('login', { name, password }).expect(200)
    await post('email', { action: 'send', current: password, email }).expect(200)
    assert.equal(out[0].kind, 'verify')
    await post('email', { action: 'verify', token: 'bad' }).expect(400)
    await post('email', { action: 'verify', token: out[0].code }).expect(200)
    assert.equal((await agent.get('/api/security')).body.verifiedEmail, email)
    assert.ok(!JSON.stringify((await agent.get('/api/public')).body).includes(email))
    await post('email-reset', { name }).expect(200)
    for (let i = 0; i < 50 && !(await users.findOne({ _id: name })).emailReset; i++)
      await new Promise((r) => setTimeout(r, 10))
    assert.equal(out[1].kind, 'reset')
    const payload = { name, token: out[1].code, password: random(20) }
    await users.updateOne({ _id: name }, { $set: { 'emailReset.expires': new Date(0) } })
    await post('redeem', payload).expect(403)
    await users.updateOne({ _id: name }, { $set: { 'emailReset.expires': new Date(Date.now() + 30000) } })
    await post('redeem', { ...payload, password }).expect(400)
    const attempts = await Promise.all([post('redeem', payload), post('redeem', payload)])
    assert.equal(attempts.filter((a) => a.status === 200).length, 1)
    assert.ok(attempts.some((a) => [403, 409].includes(a.status)))
    assert.equal(out[2].kind, 'changed')
    await post('redeem', payload).expect(403)
    await agent.get('/api/security').expect(401)
    await post('login', { name, password: payload.password }).expect(200)
  }
)
