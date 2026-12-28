import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import nodemailer from 'nodemailer'
import handler from '../api/sjm-mail.js'

test('Gmail relay rejects invalid signatures and sends a signed reset once', async t => {
  const secret = 'x'.repeat(64)
  Object.assign(process.env, {MAIL_RELAY_SECRET:secret, GMAIL_USER:'sender@example.org', GMAIL_APP_PASSWORD:'test'})
  const messages = []
  t.mock.method(nodemailer, 'createTransport', () => ({
    async sendMail(m) { messages.push(m); return {accepted:[m.to]} }
  }))
  const body = {to:'receiver@example.org',kind:'reset',code:'a'.repeat(32),at:Date.now()}
  const req = {method:'POST',body,headers:{'x-sjm-mail':'0'.repeat(64)}}
  const res = {setHeader(){},status(n){this.n=n;return this},end(){},json(){}}
  await handler(req,res)
  assert.equal(res.n,403)
  req.headers['x-sjm-mail']=createHmac('sha256',secret).update(JSON.stringify(Object.values(body))).digest('hex')
  await handler(req,res)
  assert.equal(res.n,200)
  assert.equal(messages.length,1)
  assert.equal(messages[0].to,body.to)
  assert.ok(messages[0].text.includes(body.code))
})
