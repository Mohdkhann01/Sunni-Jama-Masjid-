import nodemailer from 'nodemailer'
import { createHmac, timingSafeEqual } from 'node:crypto'

// Server-side only. Accept a signed, short-lived request for one of three fixed messages.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).end()
  const secret = process.env.MAIL_RELAY_SECRET || ''
  const user = process.env.GMAIL_USER || ''
  const pass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '')
  if (secret.length < 32 || !user || !pass) return res.status(503).end()
  const { to, kind, code, at } = req.body || {}
  const signature = req.headers['x-sjm-mail']
  if (
    !Number.isSafeInteger(at) ||
    Math.abs(Date.now() - at) > 90000 ||
    typeof signature !== 'string' ||
    !/^[a-f0-9]{64}$/.test(signature)
  )
    return res.status(403).end()
  const signed = createHmac('sha256', secret)
    .update(JSON.stringify([to, kind, code, at]))
    .digest()
  if (!timingSafeEqual(signed, Buffer.from(signature, 'hex'))) return res.status(403).end()
  if (
    typeof to !== 'string' ||
    !/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to) ||
    to.length > 150 ||
    typeof code !== 'string' ||
    !['verify', 'reset', 'changed'].includes(kind) ||
    (kind === 'changed' ? code !== '' : !/^[a-f0-9]{32}$/.test(code))
  )
    return res.status(400).end()
  const subject = {
    verify: 'Verify your recovery email',
    reset: 'Password reset code',
    changed: 'Password changed',
  }[kind]
  const text =
    kind === 'changed'
      ? 'Your password has been changed. If you did not make this change, contact the committee immediately.'
      : (kind === 'verify'
          ? 'Enter this code under Login & security to verify your email.'
          : 'Enter this code under Forgot password → I have a reset code.') +
        '\n\n' +
        code +
        '\n\nExpires in 15 minutes. Keep this code private. If you did not request it, ignore this email.'
  try {
    const transport = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user, pass },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000,
    })
    const info = await transport.sendMail({
      from: { name: 'Sunni Jama Masjid', address: user },
      to,
      subject: 'Sunni Jama Masjid · ' + subject,
      text: 'Assalamu alaikum,\n\n' + text + '\n\nSunni Jama Masjid\nRuaza Saifan Patti',
    })
    if (!info.accepted?.length) return res.status(502).end()
    return res.status(200).json({ sent: true })
  } catch {
    return res.status(502).end()
  }
}
