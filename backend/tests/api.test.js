import { TOTP } from 'otpauth'
import { existsSync } from 'node:fs'
import { archiveMonths } from '../src/services/monthly.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { MongoClient } from 'mongodb'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { ensure } from '../src/db/connection.js'
import { credentials, hmac, random } from '../src/utils/auth.js'
import { defaults } from '../src/domain/accounts.js'

const uri = process.env.TEST_MONGODB_URI
test(
  'Express + MongoDB integration',
  { skip: uri ? false : 'Set TEST_MONGODB_URI for integration tests' },
  async (t) => {
    const client = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 5000 })
    // Every run owns its unique temporary database. Never run cleanup on a supplied database name.
    const db = client.db('sjm_qa_' + random(10) + '_test')
    t.after(async () => {
      await db.dropDatabase()
      await client.close()
    })
    await ensure(db)
    const origin = 'http://localhost:5000'
    const login = { name: 'test-admin', password: random(20) }
    const viewer = { name: 'test-viewer', password: random(20) }
    await db
      .collection('users')
      .insertOne({ _id: login.name, active: true, role: 'admin', ...(await credentials(login.password)) })
    const config = {
      APP_URL: origin,
      RAZORPAY_KEY_ID: 'rzp_test_fixture',
      RAZORPAY_KEY_SECRET: random(),
      RAZORPAY_WEBHOOK_SECRET: random(),
      WA_VERSION: 'v23.0',
      WA_NUMBER_ID: '1111',
      WA_TEMPLATE: 'test_document',
      WA_LANGUAGE: 'en_US',
      WA_TOKEN: random(),
    }
    const payment = {
      id: 'pay_TEST001',
      order_id: 'order_TEST001',
      captured: true,
      amount: 20125,
      currency: 'INR',
      status: 'captured',
      created_at: 1748000000,
    }
    let media = 0,
      messages = 0,
      remotePayment = payment
    const transport = async (url, opts) => {
      if (url === 'https://api.razorpay.com/v1/orders?count=1') return Response.json({ items: [] })
      if (url === 'https://api.razorpay.com/v1/orders') {
        const input = JSON.parse(opts.body)
        assert.equal(input.currency, 'INR')
        assert.equal(input.amount, 20125)
        return Response.json({ id: payment.order_id, amount: input.amount, currency: 'INR' })
      }
      if (url.endsWith('/orders/' + payment.order_id + '/payments'))
        return Response.json({ items: [remotePayment] })
      if (url.endsWith('payments/' + payment.id)) return Response.json(remotePayment)
      if (url.endsWith('/media')) {
        assert.equal(opts.body.get('file').type, 'application/pdf')
        media++
        return Response.json({ id: 'test-id' })
      }
      if (url.endsWith('/messages')) {
        const message = JSON.parse(opts.body)
        assert.equal(message.type, 'template')
        assert.equal(message.template.components[0].parameters[0].document.id, 'test-id')
        assert.equal(message.to, '919000000000')
        messages++
        return Response.json({ messages: [{ id: 'wamid.test' }] })
      }
      throw new Error('Unexpected external URL')
    }
    const app = createApp(db, config, transport)
    const admin = request.agent(app),
      op = request.agent(app),
      anon = request(app)
    const post = (agent, path, body) =>
      agent
        .post('/api/' + path)
        .set('Origin', origin)
        .set('X-SJM', '1')
        .send(
          agent === admin &&
            (/^(settings|users|entries\/.+\/void|confirmations\/.+)$/.test(path) ||
              ['archive', 'restore', 'cancel'].includes(body?.action) ||
              body?.kind === 'gateway' ||
              (path === 'aid' && body.action === 'pay'))
            ? { ...body, _confirm: login.password }
            : body
        )
    const get = (agent, path) => agent.get('/api/' + path)
    const pub = async (q = '') => (await get(admin, 'public' + q).expect(200)).body
    const example = {
      fund: 'masjid',
      type: 'income',
      amount: '1000.35',
      party: 'QA-PERSON',
      phone: '9000000000',
      purpose: 'QA-CHANDA',
      mode: 'Cash',
      when: '2025-01-31T15:10',
      note: '=SUM(1,2)',
      requestId: randomUUID(),
    }
    let receipt
    await t.test('Protected endpoints, request origin and login', async () => {
      for (const page of ['staff', 'users', 'entries', 'export', 'entries/any/pdf'])
        await get(anon, page).expect(401)
      await post(anon, 'entries', example).expect(401)
      await post(anon, 'settings', defaults).expect(401)
      await anon.post('/api/login').send(login).expect(403)
      await post(anon, 'login', { ...login, password: random() }).expect(401)
      const result = await post(admin, 'login', login).expect(200)
      assert.equal(result.body.role, 'admin')
      assert.match(result.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/)
      assert.deepEqual((await pub()).report.all, { income: 0, expense: 0, balance: 0 })
    })
    await t.test('Privileged inactivity, private headers and input validation', async () => {
      const other = request.agent(app)
      await post(other, 'login', login).expect(200)
      const session = await db.collection('sessions').findOne({ name: login.name }, { sort: { created: -1 } })
      const response = await get(other, 'staff').expect(200)
      assert.match(response.headers['cache-control'], /no-store/)
      assert.match(response.headers['content-security-policy'], /frame-ancestors 'none'/)
      await post(other, 'entries', { ...example, detail: { $bad: 1 } }).expect(400)
      await db
        .collection('sessions')
        .updateOne({ _id: session._id }, { $set: { lastActive: new Date(Date.now() - 31 * 60000) } })
      await get(other, 'staff').expect('X-SJM-Session', 'expired').expect(401)
      await get(admin, 'staff').expect(200)
    })
    await t.test('Public directory is controlled by the admin and exposes only known fields', async () => {
      const start = (await get(anon, 'public')).body.org.directory
      assert.equal(start.district, 'Azamgarh')
      assert.equal(start.pin, '276138')
      assert.equal(start.phone, '')
      for (const invalid of [
        { pin: '123' },
        { coordinates: '91,77' },
        { instagram: 'https://example.org' },
        { email: 'broken' },
        { whatsapp: '900' },
      ])
        await post(admin, 'settings', { ...defaults, directory: invalid }).expect(400)
      await post(admin, 'settings', {
        ...defaults,
        directory: { phone: '+91 9000000000', secret: 'hidden', instagram: '@committee' },
      }).expect(200)
      const published = (await get(anon, 'public')).body.org.directory
      assert.equal(published.phone, '9000000000')
      assert.equal(published.instagram, 'committee')
      assert.equal(published.secret, undefined)
      await post(admin, 'settings', defaults).expect(200)
    })
    await t.test('Viewer permissions and revocation', async () => {
      await post(admin, 'users', viewer).expect(200)
      await post(op, 'login', viewer).expect(200)
      for (const route of ['entries', 'rentals?fund=masjid', 'staff', 'users'])
        await get(op, route).expect(403)
      await get(op, 'activity').expect(200)
      await post(op, 'entries', example).expect(403)
      await post(op, 'gateway-check', {}).expect(403)
      await post(op, 'rentals', { action: 'add' }).expect(403)
      await post(op, 'users', login).expect(403)
      await post(op, 'settings', defaults).expect(403)
      await post(op, 'entries/test/void', { reason: 'Test' }).expect(403)
      await post(admin, 'users', { name: viewer.name, active: false }).expect(200)
      await get(op, 'staff').expect(401)
    })
    await t.test('All four ledgers and idempotency under repeated requests', async () => {
      const results = await Promise.all([post(admin, 'entries', example), post(admin, 'entries', example)])
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 201])
      receipt = results[0].body.id
      assert.equal(receipt, results[1].body.id)
      await post(admin, 'entries', { ...example, amount: '1500' }).expect(409)
      for (const [fund, type, amount] of [
        ['masjid', 'expense', '60.15'],
        ['madrasa', 'income', '20'],
        ['madrasa', 'expense', '5'],
      ]) {
        await post(admin, 'entries', {
          ...example,
          amount,
          type,
          fund,
          requestId: randomUUID(),
          when: '2025-02-01T00:01',
        }).expect(201)
      }
      assert.equal(media, 0)
      const data = await pub()
      assert.deepEqual(data.report.masjid, { income: 100035, expense: 6015, balance: 94020 })
      assert.deepEqual(data.report.madrasa, { income: 2000, expense: 500, balance: 1500 })
      assert.equal(data.report.all.balance, 95520)
      assert.equal((await pub('?from=2025-02-01&to=2025-02-01')).report.all.balance, -4515)
      assert.doesNotMatch(JSON.stringify(data), /QA-PERSON|QA-CHANDA|9000000000|requestId|SUM|token|salt/)
      await post(admin, 'entries', { ...example, mode: 'Razorpay' }).expect(400)
      await post(admin, 'entries', { ...example, party: { $regex: '.*' } }).expect(400)
    })
    await t.test('Receipt PDF, exact search, safe CSV and void history', async () => {
      const { body } = await get(admin, 'entries/' + receipt + '/pdf')
        .expect(200)
        .expect('Content-Type', /pdf/)
      assert.equal(body.subarray(0, 5).toString(), '%PDF-')
      const rows = await get(admin, 'entries?search=' + receipt).expect(200)
      assert.equal(rows.body.count, 1)
      const csv = await get(admin, 'export?fund=masjid').expect(200)
      assert.match(csv.text, /"'=SUM\(1,2\)"/)
      await post(admin, 'entries/' + receipt + '/void', { reason: 'Duplicate voucher' }).expect(200)
      await post(admin, 'entries/' + receipt + '/void', { reason: 'Again' }).expect(409)
      assert.equal((await pub()).report.all.balance, -4515)
      assert.equal((await get(admin, 'entries?status=void')).body.items[0].voidBy, login.name)
    })
    await t.test('Hiding expenses also hides the balance, without changing the private report', async () => {
      await post(admin, 'settings', { ...defaults, showFunds: false, showExpense: false }).expect(200)
      const data = await pub()
      assert.deepEqual(data.report.all, { income: 2000 })
      assert.doesNotMatch(JSON.stringify(data.report), /expense|balance|masjid|madrasa/)
      assert.equal((await get(admin, 'staff')).body.report.masjid.expense, 6015)
      await post(admin, 'settings', { ...defaults, showMonths: false }).expect(200)
      assert.deepEqual((await pub()).report.months, [])
      assert.deepEqual((await pub('?from=2025-04-01')).report.all, (await pub()).report.all)
      await post(admin, 'settings', defaults).expect(200)
    })
    await t.test('Manual WhatsApp sharing never calls Meta, even with credentials', async () => {
      const entry = { ...example, consent: true, requestId: randomUUID() }
      const row = (await post(admin, 'entries', entry).expect(201)).body
      assert.equal(row.delivery, 'manual')
      await post(admin, 'entries', entry).expect(200)
      await post(admin, 'entries/' + row.id + '/send', {}).expect(409)
      assert.equal(media, 0)
      assert.equal(messages, 0)
    })
    const order = {
      amount: '201.25',
      party: 'Test payer',
      phone: '9000000000',
      purpose: 'Chanda',
      fund: 'madrasa',
    }
    const webhook = (data, sig = hmac(config.RAZORPAY_WEBHOOK_SECRET, JSON.stringify(data))) =>
      anon
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', sig)
        .send(data)
    let captured
    await t.test('Razorpay opt-in, callback verification, capture and duplicate webhooks', async () => {
      await post(admin, 'gateway-check', {}).expect(200)
      assert.equal((await get(admin, 'gateway-status')).body.test, true)
      await post(admin, 'payments/order', order).expect(403)
      await post(admin, 'settings', {
        ...defaults,
        masjidUpi: 'masjid@test',
        madrasaUpi: 'madrasa@test',
        takeDonations: true,
      }).expect(200)
      const o = (await post(admin, 'payments/order', order).expect(200)).body
      const callback = {
        token: o.token,
        razorpay_order_id: o.orderId,
        razorpay_payment_id: payment.id,
        razorpay_signature: hmac(config.RAZORPAY_KEY_SECRET, o.orderId + '|' + payment.id),
      }
      await post(anon, 'payments/verify', { ...callback, razorpay_signature: random() }).expect(403)
      await post(anon, 'payments/verify', { ...callback, token: random() }).expect(403)
      remotePayment = { ...payment, status: 'authorized', captured: false }
      await post(anon, 'payments/verify', callback).expect(409)
      assert.equal(await db.collection('entries').countDocuments({ orderId: o.orderId }), 0)
      remotePayment = { ...payment, amount: 100 }
      await post(anon, 'payments/verify', callback).expect(409)
      remotePayment = { ...payment, status: 'failed', captured: false }
      assert.equal((await post(admin, 'payments/history', {}).expect(200)).body[0].state, 'Failed')
      remotePayment = payment
      const before = (await pub()).report.all.income
      const event = { event: 'payment.captured', payload: { payment: { entity: payment } } }
      await webhook(event, random()).expect(403)
      assert.equal((await post(admin, 'payments/history', {}).expect(200)).body[0].state, 'Paid')
      assert.equal((await get(admin, 'payments/history').expect(200)).body[0].state, 'Paid')
      await get(anon, 'payments/history').expect(401)
      await webhook(event).expect(204)
      assert.equal((await get(admin, 'gateway-status')).body.event, 'payment.captured')
      const auto = await db.collection('entries').findOne({ orderId: o.orderId })
      assert.ok(auto.id && auto.mode === 'Razorpay')
      await get(anon, 'copy/' + auto.id + '/pdf').expect(200)
      await webhook(event).expect(204)
      assert.equal(await db.collection('entries').countDocuments({ orderId: o.orderId }), 1)
      const result = await post(anon, 'payments/verify', callback).expect(200)
      captured = result.body.id
      assert.equal(result.body.phone, undefined)
      assert.equal((await pub()).report.all.income - before, 20125)
      await post(admin, 'entries/' + captured + '/void', { reason: 'Bad request' }).expect(409)
      await post(anon, 'payments/receipt', { id: o.orderId, token: random() }).expect(403)
      await post(anon, 'payments/receipt', { id: o.orderId, token: o.token })
        .expect(200)
        .expect('Content-Type', /pdf/)
    })
    await t.test('Partial refund recorded once in the original fund', async () => {
      const before = (await pub()).report.madrasa.expense
      const event = {
        event: 'refund.processed',
        payload: {
          refund: {
            entity: {
              id: 'rfnd_TEST001',
              payment_id: payment.id,
              status: 'processed',
              currency: 'INR',
              created_at: 1748000050,
              amount: 1000,
            },
          },
        },
      }
      await webhook(event).expect(204)
      await webhook(event).expect(204)
      assert.equal((await pub()).report.madrasa.expense - before, 1000)
      assert.equal((await get(admin, 'entries?search=rfnd_TEST001')).body.items[0].originalId, captured)
    })
    const account = async (fund = 'masjid') => (await get(admin, 'rentals?fund=' + fund).expect(200)).body[0]
    const mutate = (b) => post(admin, 'rentals', { requestId: randomUUID(), fund: 'masjid', ...b })
    const add = { action: 'add', name: 'Test chairs', stock: '3', rate: '15.25', basis: 'day' }
    const issue = {
      action: 'issue',
      qty: '2',
      rate: '15.25',
      basis: 'day',
      party: 'QA renter',
      phone: example.phone,
      address: 'private address',
      note: 'private note',
      start: '2025-01-01',
      due: '2025-01-02',
    }
    await t.test(
      'Both registers isolate stock, freeze prices, prevent concurrent over-issue and count inclusive days',
      async () => {
        await mutate(add).expect(201)
        await mutate({ ...add, fund: 'madrasa' }).expect(201)
        const it = await account()
        const itemId = it._id
        await mutate({ ...issue, itemId, version: it.version, qty: '4' }).expect(409)
        await mutate({ ...issue, itemId, version: it.version, fund: 'madrasa' }).expect(409)
        const out = await Promise.all([1, 2].map(() => mutate({ ...issue, itemId, version: it.version })))
        assert.deepEqual(out.map((x) => x.status).sort(), [200, 409])
        const assigned = await account()
        const loanId = assigned.loans[0].id
        assert.equal(assigned.available, 1)
        assert.equal((await account('madrasa')).available, 3)
        await mutate({
          ...add,
          action: 'edit',
          itemId,
          version: assigned.version,
          active: true,
          stock: 1,
        }).expect(400)
        await mutate({
          ...add,
          action: 'edit',
          itemId,
          version: assigned.version,
          active: true,
          rate: '21',
        }).expect(200)
        const edited = await account()
        assert.equal(edited.rate, 2100)
        assert.equal(edited.loans[0].rate, 1525)
        await mutate({ action: 'extend', itemId, loanId, version: edited.version, due: '2025-01-10' }).expect(
          200
        )
        await mutate({
          action: 'return',
          itemId,
          loanId,
          version: (await account()).version,
          returned: '2025-01-02',
        }).expect(200)
        const closed = await account()
        assert.equal(closed.available, 3)
        assert.equal(closed.loans[0].charge, 6100)
        const before = (await pub()).report.masjid.income
        const rent = {
          action: 'pay',
          itemId,
          loanId,
          version: closed.version,
          amount: '15.50',
          mode: 'Cash',
          when: '2025-01-01T12:01',
          requestId: randomUUID(),
        }
        await mutate({ ...rent, amount: '62' }).expect(409)
        const paid = (await mutate(rent).expect(200)).body.entry
        assert.match(paid.id, /^MSR-/)
        assert.equal((await mutate(rent).expect(200)).body.entry.id, paid.id)
        assert.equal((await account()).loans[0].outstanding, 4550)
        assert.equal((await pub()).report.masjid.income - before, 1550)
        const result = (await post(anon, 'verify', { id: paid.id.toLowerCase() }).expect(200)).body
        assert.equal(result.party, issue.party)
        assert.equal(result.paise, 1550)
        assert.equal(result.when, rent.when)
        assert.doesNotMatch(JSON.stringify(result), /private address|private note|phone|consent|9000000000/)
        await post(anon, 'verify', { id: paid.id.slice(0, -1) }).expect(400)
        await post(admin, 'entries/' + paid.id + '/void', { reason: 'Correct test' }).expect(200)
        assert.equal((await post(anon, 'verify', { id: paid.id })).body.status, 'void')
        assert.equal((await account()).loans[0].outstanding, 6100)
      }
    )
    await t.test(
      'Guest rental payment accepts a custom amount, rejects overpayment, updates the correct ledger and handles refunds',
      async () => {
        const it = await account('madrasa')
        const rentalId = randomUUID()
        await mutate({
          ...issue,
          itemId: it._id,
          requestId: rentalId,
          version: it.version,
          fund: 'madrasa',
          qty: '1',
          rate: '225',
          basis: 'fixed',
        }).expect(200)
        const b = { ...order, rentalId, anonymous: true }
        await post(admin, 'payments/order', { ...b, amount: '225.01' }).expect(409)
        await post(admin, 'payments/order', { ...b, phone: '' }).expect(400)
        await post(admin, 'payments/order', { ...b, party: '' }).expect(400)
        payment.order_id = 'order_TEST002'
        payment.id = 'pay_TEST002'
        const before = (await pub()).report.madrasa.income
        const o = (await post(admin, 'payments/order', b).expect(200)).body
        await post(admin, 'payments/order', b).expect(409)
        const payload = {
          token: o.token,
          razorpay_order_id: o.orderId,
          razorpay_payment_id: payment.id,
          razorpay_signature: hmac(config.RAZORPAY_KEY_SECRET, o.orderId + '|' + payment.id),
        }
        const e = (await post(anon, 'payments/verify', payload).expect(200)).body
        assert.match(e.id, /^MDR-/)
        assert.equal((await account('madrasa')).loans[0].outstanding, 2375)
        assert.equal((await pub()).report.madrasa.income - before, 20125)
        await webhook({
          event: 'refund.processed',
          payload: {
            refund: {
              entity: {
                id: 'rfnd_TEST002',
                payment_id: payment.id,
                status: 'processed',
                currency: 'INR',
                created_at: 1748000050,
                amount: 1000,
              },
            },
          },
        }).expect(204)
        assert.equal((await account('madrasa')).loans[0].outstanding, 3375)
        const visible = (await get(admin, 'activity')).body
        assert.equal(visible.rentals.madrasa[0].loans[0].outstanding, 3375)
        assert.doesNotMatch(
          JSON.stringify(visible),
          /9000000000|private note|private address|paymentId|MSR-|MDR-|TEST002/
        )
        assert.equal(visible.items.find((e) => e.purpose.startsWith('Rent')).party, '—')
      }
    )
    await t.test(
      'Only logged-in readers get published PDF and CSV files. Disabling a reader revokes both.',
      async () => {
        const links = [
          'report/pdf?fund=masjid',
          'report/csv?kind=monthly',
          'report/csv?kind=entries',
          'report/csv?kind=rentals',
          'report/csv?kind=stock',
        ]
        for (const link of links) await get(anon, link).expect(401)
        await post(admin, 'users', { name: viewer.name, active: true }).expect(200)
        await post(op, 'login', viewer).expect(200)
        await get(op, 'staff/report/pdf').expect(403)
        await get(op, 'export').expect(403)
        await post(admin, 'settings', { ...defaults, showNames: false }).expect(200)
        for (const link of links) {
          const file = await get(op, link).expect(200)
          if (link.includes('pdf')) assert.equal(file.body.subarray(0, 5).toString(), '%PDF-')
          else {
            assert.match(file.type, /csv/)
            assert.doesNotMatch(file.text, /9000000000|QA-PERSON|QA renter|private note|address|MSR-|MDR-/)
          }
        }
        await post(admin, 'settings', { ...defaults, showMonths: false }).expect(200)
        for (const link of links.slice(1)) await get(op, link).expect(403)
        await get(op, 'report/pdf?from=2025-02-01').expect(403)
        assert.equal((await get(admin, 'activity')).body.visible, false)
        await post(admin, 'users', { name: viewer.name, active: false }).expect(200)
        for (const link of links) await get(op, link).expect(401)
        await post(admin, 'settings', defaults).expect(200)
      }
    )
    await t.test(
      'Archived monthly PDF, duplicate requests, fund-specific PDFs and backdated correction',
      async () => {
        const path = 'staff/report/pdf?from=2025-01-01&to=2025-01-31'
        await archiveMonths(db, config)
        const first = await get(admin, path).expect(200)
        const again = await get(admin, path).expect(200)
        assert.deepEqual(first.body, again.body)
        assert.equal(await db.collection('monthlyPDFs').countDocuments({ _id: '2025-01' }), 1)
        await post(admin, 'entries', { ...example, requestId: randomUUID() }).expect(201)
        const revised = await get(admin, path).expect(200)
        assert.notDeepEqual(revised.body, first.body)
        for (const fund of ['masjid', 'madrasa'])
          for (const type of ['income', 'expense'])
            await get(admin, path + '&fund=' + fund + '&type=' + type)
              .expect('Content-Type', /pdf/)
              .expect(200)
      }
    )
    await t.test(
      'All 24 entry pages available with compiled assets',
      { skip: !existsSync(new URL('../../frontend/dist/index.html', import.meta.url)) },
      async () => {
        for (const slug of [
          'index',
          'about',
          'contact',
          'terms',
          'privacy',
          'refunds',
          'tools',
          'pay',
          'guide',
          'verify',
          'admin',
          'reports',
          'masjid',
          'madrasa',
          'settings',
          'login',
          'donate',
          'receipts',
          ...['masjid', 'madrasa'].flatMap((f) => ['income', 'expense', 'rentals'].map((k) => f + '-' + k)),
        ]) {
          const res = await anon.get('/' + slug + '.html').expect(200)
          assert.match(res.text, new RegExp('data-page="' + slug + '"'))
          assert.match(res.text, /src="\/assets\//)
        }
        await anon.get('/.env').expect(404)
      }
    )

    await t.test('Household access, single monthly charge, manual payment and masked copy', async () => {
      await get(anon, 'community').expect(401)
      await post(anon, 'payments/order', order).expect(401)
      await post(admin, 'users', { name: viewer.name, active: true }).expect(200)
      await post(op, 'login', viewer).expect(200)
      const link = { action: 'house', label: 'Home 1', owner: viewer.name }
      await post(op, 'community', link).expect(403)
      await post(admin, 'community', link).expect(200)
      const bill = { action: 'bill', amount: '250', month: '2025-02', fund: 'masjid' }
      await post(admin, 'community', bill).expect(200)
      await post(admin, 'community', bill).expect(200)
      const bills = (await get(op, 'community')).body.bills
      assert.equal(bills.length, 1)
      const before = (await pub()).report.masjid.income
      const collect = {
        ...example,
        requestId: randomUUID(),
        id: bills[0]._id,
        action: 'collect',
        amount: '100',
      }
      const e = (await post(admin, 'community', collect).expect(200)).body.entry
      assert.equal((await post(admin, 'community', collect).expect(200)).body.entry.id, e.id)
      assert.equal((await get(op, 'community')).body.mine[0].id, e.id)
      assert.equal((await pub()).report.masjid.income - before, 10000)
      assert.equal((await get(op, 'community')).body.bills[0].outstanding, 15000)
      await post(admin, 'community', { ...collect, amount: '151' }).expect(409)
      assert.equal((await post(anon, 'verify', { id: e.id })).body.mobile, '******0000')
      await get(anon, 'copy/' + e.id + '/pdf')
        .expect(200)
        .expect('Content-Type', /pdf/)
    })
    await t.test('Online household payment, replay, role checks and editable notice', async () => {
      const home = (await get(anon, 'public')).body
      assert.deepEqual(Object.keys(home).sort(), [
        'content',
        'donations',
        'formOptions',
        'homeTotals',
        'mailEnabled',
        'org',
        'user',
      ])
      assert.deepEqual(home.homeTotals, (await pub()).report.all)
      const update = { action: 'content', notice: 'Meeting', Fajr: '05:30' }
      await post(op, 'community', update).expect(403)
      await post(admin, 'community', update).expect(200)
      assert.equal((await pub()).content.notice, 'Meeting')
      await post(admin, 'settings', {
        ...defaults,
        masjidUpi: 'masjid@test',
        madrasaUpi: 'madrasa@test',
        takeDonations: true,
      }).expect(200)
      await post(admin, 'community', {
        action: 'bill',
        month: '2025-03',
        amount: '201.25',
        fund: 'madrasa',
      }).expect(200)
      const dueId = (await get(op, 'community')).body.bills[0]._id
      await post(op, 'payments/order', { ...order, dueId: 'someone:madrasa:2025-03' }).expect(409)
      payment.id = 'pay_HOUSE123'
      payment.order_id = 'order_HOUSE123'
      const o = (await post(op, 'payments/order', { ...order, dueId }).expect(200)).body
      const cb = {
        token: o.token,
        razorpay_order_id: o.orderId,
        razorpay_payment_id: payment.id,
        razorpay_signature: hmac(config.RAZORPAY_KEY_SECRET, o.orderId + '|' + payment.id),
      }
      await post(op, 'payments/verify', cb).expect(200)
      await post(op, 'payments/verify', cb).expect(200)
      const c = (await get(op, 'community')).body
      assert.equal(c.bills[0].outstanding, 0)
      assert.equal(c.bills[0].receipts.length, 1)
      assert.equal(c.mine.filter((e) => e.id === c.bills[0].receipts[0]).length, 1)
    })
    await t.test('No OTP signup, admin-only home assignment and mobile login', async () => {
      const member = request.agent(app)
      const info = {
        fullName: 'Test Member',
        phone: '9876543210',
        password: random(16),
        role: 'admin',
        owner: viewer.name,
      }
      await post(anon, 'register', { ...info, phone: '123' }).expect(400)
      const created = await post(member, 'register', info).expect(200)
      assert.equal(created.body.role, 'viewer')
      await post(anon, 'register', info).expect(409)
      const before = (await get(member, 'community').expect(200)).body
      assert.deepEqual(before.houses, [])
      assert.equal(before.members, undefined)
      const link = { action: 'house', owner: info.phone, label: 'House 12' }
      await post(member, 'community', link).expect(403)
      const list = (await get(admin, 'community')).body.members
      assert.deepEqual(
        list.find((x) => x._id === info.phone),
        { _id: info.phone, fullName: info.fullName }
      )
      await post(admin, 'community', link).expect(200)
      await post(member, 'logout', {}).expect(200)
      await post(member, 'login', { name: info.phone, password: info.password }).expect(200)
      assert.deepEqual(
        (await get(member, 'community')).body.houses.map((h) => h.label),
        [link.label]
      )
    })
    await t.test('Admin links an existing rental and only its member sees it in personal dues', async () => {
      const it = await account('madrasa')
      const loan = it.loans.find((l) => !l.cancelled)
      const b = { ...order, rentalId: loan.id, amount: '1' }
      await post(op, 'payments/order', b).expect(403)
      await mutate({
        action: 'assign',
        itemId: it._id,
        loanId: loan.id,
        version: it.version,
        fund: 'madrasa',
        member: viewer.name,
      }).expect(200)
      const related = (await get(op, 'community')).body.rentals
      assert.deepEqual(
        related.map((l) => l.id),
        [loan.id]
      )
      assert.equal(related[0].phone, undefined)
      const other = request.agent(app)
      const credentials = { name: 'second-member', password: random(20) }
      await post(admin, 'users', credentials).expect(200)
      await post(other, 'login', credentials).expect(200)
      assert.deepEqual((await get(other, 'community')).body.rentals, [])
      await post(other, 'payments/order', b).expect(403)
    })
    await t.test('Manual income appears in the selected member account only once', async () => {
      const data = { ...example, requestId: randomUUID(), member: viewer.name }
      const row = (await post(admin, 'entries', data).expect(201)).body
      await post(admin, 'entries', data).expect(200)
      await post(admin, 'entries', { ...data, member: 'second-member' }).expect(409)
      assert.equal((await get(op, 'community')).body.mine.filter((e) => e.id === row.id).length, 1)
    })
    await t.test('Only admin can log manual payments. Older claims remain reviewable.', async () => {
      for (const kind of ['Donation', 'House', 'Rent']) {
        await post(op, 'confirmations', { ...example, kind }).expect(403)
      }
      await get(op, 'methods').expect(403)
      await post(admin, 'record', {
        kind: 'gateway',
        values: { upiId: 'committee@bank', cash: 'On', upi: 'On', bank: 'On', cheque: 'On', other: 'On' },
      }).expect(200)
      assert.match((await get(admin, 'methods').expect(200)).body.qr, /^data:image/)
      const manual = {
        ...example,
        mode: 'QR code',
        requestId: randomUUID(),
        ref: 'QA-QR-001',
        member: viewer.name,
      }
      await post(op, 'entries', manual).expect(403)
      await post(admin, 'entries', { ...manual, ref: '' }).expect(400)
      const { id } = (await post(admin, 'entries', manual).expect(201)).body
      assert.equal((await post(admin, 'entries', manual).expect(200)).body.id, id)
      await get(op, 'copy/' + id + '/pdf').expect(200)
      await post(admin, 'entries', {
        ...manual,
        ref: 'qa qr 001',
        mode: 'UPI',
        requestId: randomUUID(),
      }).expect(409)
      await admin.post('/api/settings').set('Origin', origin).set('X-SJM', '1').send(defaults).expect(403)
      await get(admin, 'today').expect(200)
      const old = randomUUID()
      await db.collection('confirmations').insertOne({
        _id: old,
        kind: 'Donation',
        payer: viewer.name,
        state: 'pending',
        slot: old,
        created: new Date(),
        input: {
          fund: 'masjid',
          mode: 'Cash',
          type: 'income',
          purpose: 'Donation',
          party: 'Earlier payment',
          paise: 900,
          phone: '9000000000',
        },
      })
      await post(op, 'confirmations/' + old, { decision: 'confirm' }).expect(403)
      await post(admin, 'confirmations/' + old, { decision: 'confirm' }).expect(200)
      await post(admin, 'confirmations/' + old, { decision: 'confirm' }).expect(409)
    })
    await t.test('School access, fee posting, archive, receipt and workbook', async () => {
      const student = {
        kind: 'students',
        values: {
          name: 'Student',
          admission: 'S-1',
          className: 'One',
          parent: viewer.name,
          phone: '9123456789',
          address: 'House 1',
        },
      }
      await post(op, 'record', student).expect(403)
      await get(op, 'books').expect(403)
      await get(anon, 'showcase').expect(200)
      const { id } = (await post(admin, 'record', student).expect(200)).body
      assert.ok((await get(op, 'tools').expect(200)).body.children.some((x) => x._id === id))
      const fee = (
        await post(admin, 'record', {
          kind: 'fees',
          values: { student: id, month: '2026-02', amount: '125', description: 'February fees' },
        }).expect(200)
      ).body
      const settle = { kind: 'fees', id: fee.id, version: 1, action: 'post', mode: 'Cash' }
      const { receipt } = (await post(admin, 'record', settle).expect(200)).body
      await post(admin, 'record', settle).expect(409)
      await get(anon, 'copy/' + receipt + '/pdf?format=thermal')
        .expect(200)
        .expect('Content-Type', /pdf/)
      await post(admin, 'record', { kind: 'students', id, version: 1, action: 'archive' }).expect(200)
      assert.ok(!(await get(op, 'tools')).body.children.some((x) => x._id === id))
      await post(admin, 'record', { kind: 'students', id, version: 2, action: 'restore' }).expect(200)
      await get(admin, 'books?xlsx=1').expect(200).expect('Content-Disposition', /xlsx/)
    })
    await t.test('Assistant enforces scope and produces annual statement', async () => {
      await post(anon, 'ask', { question: 'income' }).expect(401)
      assert.match((await post(op, 'ask', { question: 'Annual report' })).body.answer, /permission/)
      const result = await post(admin, 'ask', { question: 'Annual report 2025' }).expect(200)
      await admin.get(result.body.link).expect(200).expect('Content-Type', /pdf/)
      assert.match(
        (await post(admin, 'ask', { question: 'Pichle 6 months bijli ka kharcha' })).body.answer,
        /electricity/
      )
      assert.match((await post(op, 'ask', { question: 'Mera kitna baki hai?' })).body.answer, /My household/)
    })
    await t.test('Welfare review is private, fund-limited and posted once', async () => {
      const profile = {
        kind: 'beneficiaries',
        values: {
          name: 'Private family',
          familyCode: 'A1',
          contact: 'private',
          address: 'private',
          dependents: '1',
          assistance: 'Medical',
          status: 'Eligible',
        },
      }
      await post(op, 'record', profile).expect(403)
      await post(admin, 'record', profile).expect(200)
      assert.equal((await get(op, 'aid')).body.registry.length, 0)
      assert.equal((await get(admin, 'aid')).body.registry.length, 1)
      assert.ok(!JSON.stringify((await get(anon, 'showcase')).body).includes('Private family'))
      const requestBody = {
        action: 'apply',
        name: 'Private applicant',
        contact: 'private',
        details: 'private case',
        amount: '500',
        cause: 'Medical',
        pool: 'Khairat',
        fund: 'masjid',
      }
      const { id } = (await post(op, 'aid', requestBody).expect(200)).body
      const approval = { action: 'approve', id, decision: 'Verified' }
      await post(op, 'aid', approval).expect(403)
      await post(admin, 'aid', approval).expect(200)
      const payout = { action: 'pay', id, mode: 'Cash' }
      await post(admin, 'aid', payout).expect(409)
      await post(admin, 'entries', {
        ...example,
        requestId: randomUUID(),
        purpose: 'Khairat',
        amount: '600',
      }).expect(201)
      const { receipt } = (await post(admin, 'aid', payout).expect(200)).body
      await post(admin, 'aid', payout).expect(409)
      const entry = await db.collection('entries').findOne({ id: receipt })
      assert.equal(entry.paise, 50000)
      assert.ok(!JSON.stringify(entry).includes('Private applicant'))
      const data = (await get(admin, 'aid')).body
      assert.equal(data.accounts.find((x) => x.pool === 'Khairat' && x.fund === 'masjid').available, 10000)
      assert.equal((await get(op, 'aid')).body.accounts.length, 0)
    })
    await t.test('Collector assignments, cash replay and independent handover', async () => {
      await get(op, 'field').expect(403)
      const creds = { name: 'field-qa', password: random(20) }
      await db.collection('users').insertOne({
        _id: creds.name,
        role: 'viewer',
        rights: ['collect', 'ledger', 'houses', 'rentals', 'review'],
        active: true,
        ...(await credentials(creds.password)),
      })
      const c = request.agent(app)
      await db.collection('limits').deleteMany({})
      await post(c, 'login', creds).expect(200)
      await get(c, 'staff').expect(200)
      await post(c, 'entries', example).expect(403)
      await post(c, 'community', { action: 'collect' }).expect(403)
      await post(c, 'rentals', { action: 'pay' }).expect(403)
      await post(c, 'confirmations/old', { decision: 'confirm' }).expect(403)
      await post(admin, 'community', {
        action: 'bill',
        amount: '250',
        month: '2026-07',
        owner: viewer.name,
        fund: 'masjid',
      }).expect(200)
      const bill = await db.collection('dues').findOne({ owner: viewer.name, month: '2026-07' })
      const cash = { action: 'cash', amount: '75', party: 'A payer', id: bill._id, requestId: randomUUID() }
      await post(c, 'field', cash).expect(403)
      await post(admin, 'field', { action: 'assign', owner: viewer.name, collector: creds.name }).expect(200)
      assert.match(
        (await post(admin, 'field', { action: 'qr', owner: viewer.name })).body.image,
        /^data:image/
      )
      assert.equal((await get(c, 'field')).body.houses.length, 1)
      const ownHouse = (await get(op, 'community')).body.houses[0]
      assert.ok(ownHouse && !('collector' in ownHouse) && !('qr' in ownHouse))
      const pending = await db
        .collection('confirmations')
        .insertOne({ dueId: bill._id, slot: 'pending-field-test', state: 'pending', payer: viewer.name })
      assert.ok((await get(c, 'field')).body.bills.find((x) => x.id === bill._id).awaiting)
      await post(admin, 'field', cash).expect(409)
      await db.collection('confirmations').deleteOne({ _id: pending.insertedId })
      const before = (await pub()).report.masjid.income
      await post(c, 'field', cash).expect(403)
      const { receipt: id } = (await post(admin, 'field', cash).expect(200)).body
      assert.equal((await post(admin, 'field', cash)).body.receipt, id)
      await post(admin, 'field', { action: 'submit', id }).expect(200)
      await post(c, 'field', { action: 'accept', id }).expect(403)
      await post(admin, 'field', { action: 'accept', id }).expect(409)
      await db.collection('users').updateOne({ _id: creds.name }, { $addToSet: { rights: 'handover' } })
      await post(c, 'field', { action: 'accept', id }).expect(200)
      await post(admin, 'field', { action: 'accept', id }).expect(409)
      assert.equal((await pub()).report.masjid.income - before, 7500)
    })
    await t.test('Production frontend origin and manual staff grants', async () => {
      const frontend = 'https://sunni-jama-masjid-navy.vercel.app'
      const prod = request(createApp(db, { ...config, APP_URL: frontend, NODE_ENV: 'production' }, transport))
      for (const [url, status] of [
        [frontend, 200],
        ['https://example.org', 403],
      ]) {
        await prod.post('/api/logout').set('Origin', url).set('X-SJM', '1').send({}).expect(status)
      }
      const grant = {
        action: 'role',
        name: viewer.name,
        position: 'Madrasa Manager',
        rights: ['school'],
        current: login.password,
      }
      await post(admin, 'security', grant).expect(200)
      await get(op, 'tools').expect(401)
      await post(op, 'login', viewer).expect(200)
      const tools = (await get(op, 'tools')).body
      assert.ok(tools.schema.students && !tools.schema.brand)
      await post(op, 'settings', {}).expect(403)
    })
    await t.test('Authenticator setup and replay protection', async () => {
      const current = viewer.password
      await post(op, 'security', { action: 'setup', current }).expect(200)
      const session = await db.collection('sessions').findOne({ name: viewer.name, draft: { $exists: true } })
      const code = new TOTP({ secret: session.draft }).generate()
      await post(op, 'security', { action: 'enable', current, code }).expect(200)
      await post(op, 'login', { ...viewer, code }).expect(200)
      await post(op, 'login', { ...viewer, code }).expect(401)
    })
    await t.test('Member UPI partial bill and rent, pending lock and rejection', async () => {
      const c = async () => (await get(op, 'community').expect(200)).body
      const bill = (await c()).bills.find((d) => d.outstanding > 0)
      const rent = (await c()).rentals.find((d) => d.outstanding > 0)
      assert.ok(bill && rent)
      for (const target of [bill, rent]) {
        const isBill = target === bill
        const claim = {
          ...order,
          purpose: 'Other',
          amount: '1',
          fund: target.fund,
          receiver: target.fund + '@test',
          utr: isBill ? '101010101011' : '101010101012',
          ...(isBill ? { dueId: target._id } : { rentalId: target.id }),
        }
        await post(op, 'upi/quote', claim).expect(200)
        await post(op, 'upi/submit', claim).expect(200)
        await post(op, 'upi/quote', claim).expect(409)
        const pending = async () =>
          (await db.collection('confirmations').findOne({ reference: claim.utr, state: 'pending' }))._id
        await post(admin, 'confirmations/' + (await pending()), {
          decision: 'reject',
          reason: 'Check reference',
        }).expect(200)
        await post(op, 'upi/submit', claim).expect(200)
        await post(admin, 'confirmations/' + (await pending()), { decision: 'confirm' }).expect(200)
        const after = await c()
        const current = isBill
          ? after.bills.find((d) => d._id === target._id)
          : after.rentals.find((d) => d.id === target.id)
        assert.equal(current.outstanding, target.outstanding - 100)
      }
    })
    await t.test('Direct UPI guest donation, privacy, duplicate UTR and approval', async () => {
      await post(admin, 'settings', {
        ...defaults,
        masjidUpi: 'mosque@test',
        madrasaUpi: 'school@test',
        takeDonations: true,
      }).expect(200)
      const q = (await post(anon, 'upi/quote', order).expect(200)).body
      assert.equal(new URL(q.link).searchParams.get('am'), '201.25')
      assert.equal(q.receiver, 'school@test')
      assert.match(q.qr, /^data:image\/png/)
      const b = { ...order, receiver: q.receiver, utr: '123456789123' }
      await post(anon, 'upi/submit', { ...b, proof: 'data:image/jpeg;base64,/9j/AAAA' }).expect(400)
      await post(anon, 'upi/submit', { ...b, utr: '1234' }).expect(400)
      await post(anon, 'upi/submit', { ...b, dueId: 'unsafe' }).expect(401)
      await post(anon, 'upi/submit', { ...b, receiver: 'wrong@test' }).expect(409)
      const { token } = (await post(anon, 'upi/submit', b).expect(200)).body
      await post(anon, 'upi/submit', b).expect(409)
      const status = async () => (await post(anon, 'upi/status', { token }).expect(200)).body
      assert.equal((await status()).state, 'pending')
      assert.equal(await db.collection('entries').countDocuments({ transferRef: b.utr }), 0)
      const row = await db.collection('confirmations').findOne({ tracking: token })
      await post(admin, 'confirmations/' + row._id, { decision: 'confirm' }).expect(200)
      const result = await status()
      assert.equal(result.state, 'confirmed')
      assert.ok(result.receipt)
      assert.equal(result.phone, undefined)
      await get(anon, 'copy/' + result.receipt + '/pdf').expect(200)
      assert.equal(await db.collection('entries').countDocuments({ transferRef: b.utr }), 1)
      await post(admin, 'confirmations/' + row._id, { decision: 'confirm' }).expect(409)
    })
    await t.test('Sign out, rotate password and invalidate old sessions', async () => {
      await post(admin, 'logout', {}).expect(200)
      await get(admin, 'staff').expect(401)
      await post(admin, 'login', login).expect(200)
      await post(admin, 'password', { current: login.password, password: random(20) }).expect(200)
      await get(admin, 'staff').expect(401)
      await post(admin, 'login', login).expect(401)
    })
  }
)
