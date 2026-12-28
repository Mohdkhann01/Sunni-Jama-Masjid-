import { check, clean } from '../domain/accounts.js'
import { digest, random, credentials } from '../utils/auth.js'
import { limit } from '../middleware/rateLimit.js'
export function emailAddress(value) {
  const email = clean(value, 254, true, 'Email').toLowerCase()
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email address.')
  return email
}
export function emailAuth(app, db, cfg, checkPassword) {
  const users = db.collection('users'), sessions = db.collection('sessions')
  const ready = () => check(cfg.RESEND_API_KEY && cfg.EMAIL_FROM, 'Email service is not configured. Contact the committee.', 503)
  async function send(email, subject, token) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${cfg.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: cfg.EMAIL_FROM, to: [email], subject, text: `Your Sunni Jama Masjid security code: ${token}\nExpires in 15 minutes. Do not share this code.` }),
      signal: AbortSignal.timeout(10000)
    })
    check(response.ok, 'Email delivery unavailable. Try again later.', 503)
  }
  const expiry = () => new Date(Date.now() + 900000)
  app.post('/api/email/enroll', async (req,res) => {
    check(req.user, 'Login required.', 401); ready()
    await limit(db,'email-enroll',req.user._id,3)
    await limit(db,'email-enroll-ip',req.ip,8)
    check(await checkPassword(req.user,req.body.current),'Current password incorrect.',403)
    const email = emailAddress(req.body.email), token = random(16)
    await users.updateOne({_id:req.user._id,version:req.user.version},{$set:{pendingEmail:email,emailProof:digest(token),emailProofExpiry:expiry()}})
    await send(email,'Verify your account email',token)
    res.json({ok:true})
  })
  app.post('/api/email/verify', async (req,res) => {
    check(req.user,'Login required.',401)
    await limit(db,'email-verify',req.user._id,8)
    const token = digest(clean(req.body.token,64,true)), u = req.user
    check(u.pendingEmail && u.emailProof === token && u.emailProofExpiry > new Date(),'Invalid or expired code.',403)
    const r = await users.updateOne({_id:u._id,version:u.version,emailProof:token,emailProofExpiry:{$gt:new Date()}},{$set:{verifiedEmail:u.pendingEmail},$unset:{pendingEmail:'',emailProof:'',emailProofExpiry:'',emailResetHash:'',emailResetExpiry:''}})
    check(r.modifiedCount,'Verification expired.',409); res.json({ok:true})
  })
  app.post('/api/email/recover', async (req,res) => {
    ready(); await limit(db,'email-recover-ip',req.ip,5)
    const email = emailAddress(req.body.email)
    await limit(db,'email-recover-address',email,3)
    const u = await users.findOne({verifiedEmail:email,active:true})
    if(u){
      const token=random(32)
      await users.updateOne({_id:u._id,version:u.version,verifiedEmail:email},{$set:{emailResetHash:digest(token),emailResetExpiry:expiry()}})
      try { await send(email,'Password reset code',token) } catch { console.error('Recovery email delivery failed') }
    }
    res.json({ok:true})
  })
  app.post('/api/email/reset', async (req,res) => {
    await limit(db,'email-reset-ip',req.ip,6)
    const email=emailAddress(req.body.email), token=digest(clean(req.body.token,64,true))
    const filter={verifiedEmail:email,active:true,emailResetHash:token,emailResetExpiry:{$gt:new Date()}}
    const u=await users.findOne(filter)
    check(u,'Invalid or expired reset code.',403)
    const c=await credentials(req.body.password)
    const r=await users.updateOne({...filter,version:u.version},{$set:c,$unset:{emailResetHash:'',emailResetExpiry:'',resetHash:'',expires:'',pendingEmail:'',emailProof:'',emailProofExpiry:''}})
    check(r.modifiedCount,'Reset expired.',409)
    await sessions.deleteMany({name:u._id}); res.json({ok:true})
  })
}
