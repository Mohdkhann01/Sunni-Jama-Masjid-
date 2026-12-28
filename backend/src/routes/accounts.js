import { publicDirectory } from '../domain/directory.js'
import { check, identity, parseSettings, modes, purposes } from '../domain/accounts.js'
import { settings } from '../db/connection.js'
import { report } from '../db/ledger.js'
import { safeUser } from '../utils/auth.js'
import { requireAdmin } from '../middleware/security.js'
import { limit } from '../middleware/rateLimit.js'

import { waEnabled } from '../services/whatsapp.js'

export function accountRoutes(app, db, cfg) {
  const status = (s) => ({
    donations: !!(s.takeDonations && (s.masjidUpi || s.madrasaUpi)),
    test: false,
    paymentsReady: !!(s.masjidUpi || s.madrasaUpi),
    whatsapp: waEnabled(cfg),
  })
  const summary = (privateData) => async (req, res) => {
    const s = await settings(db)
    const org = { ...identity(s), directory: publicDirectory(s.directory) }
    if (!req.user) {
      const fields = [
        'notice',
        'homeTitle',
        'homeSubtitle',
        'homeDescription',
        'Fajr',
        'Dhuhr',
        'Asr',
        'Maghrib',
        'Isha',
        'Jumuah',
      ]
      const text = (await db.collection('community').findOne({ _id: 'guide' }))?.text || {}
      const content = Object.fromEntries(fields.map((key) => [key, text[key] || '']))
      const { all } = await report(db, {}, s, false)
      return res.json({
        org,
        donations: status(s).donations,
        formOptions: { purposes },
        user: null,
        content,
        homeTotals: all,
        mailEnabled: app.locals.mail.enabled,
      })
    }
    const result = await report(db, privateData || s.showMonths ? req.query : {}, s, privateData)
    const options = structuredClone(purposes)
    if (privateData) {
      const custom = await db.collection('registers').find({ kind: 'categories', deleted: false }).toArray()
      for (const fund of Object.values(options))
        for (const c of custom) {
          const choices = fund[c.direction.toLowerCase()]
          if (!choices.includes(c.name)) choices.push(c.name)
        }
    }
    res.json({
      org,
      content: (await db.collection('community').findOne({ _id: 'guide' }))?.text || {},
      formOptions: {
        modes: req.user.role === 'admin' && !req.user.delegated ? modes : [],
        purposes: options,
      },
      user: {
        ...safeUser(req.user),
        ...(req.user.delegated ? { delegated: true } : {}),
        rights: req.user.rights || [],
        position: req.user.position || '',
        fullName: req.user.fullName || '',
      },
      report: result,
      ...(privateData && !req.user.delegated
        ? { ...status(s), settings: s }
        : { donations: status(s).donations, test: status(s).test, showMonths: s.showMonths }),
    })
  }
  app.get(
    '/api/public',
    async (req, _res, next) => {
      await limit(db, 'public', req.ip, 600, 60000)
      next()
    },
    summary(false)
  )
  app.get('/api/staff', requireAdmin, summary(true))
  app.post('/api/settings', requireAdmin, async (req, res) => {
    const s = parseSettings(req.body)
    check(
      !s.takeDonations || s.masjidUpi || s.madrasaUpi,
      'Enter at least one UPI ID before enabling payments.'
    )
    await db
      .collection('config')
      .updateOne({ _id: 'settings' }, { $set: { ...s, updatedBy: req.user._id, updatedAt: new Date() } })
    res.json(s)
  })
}
