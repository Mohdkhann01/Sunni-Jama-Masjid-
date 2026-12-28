import { can } from './access.js'
import { balances } from '../routes/community.js'
import { clean, localTime } from '../domain/accounts.js'
import { limit } from '../middleware/rateLimit.js'

// A small on-device-style text classifier. Only a known intent selects a fixed query.
const examples = {
  electricity: 'electricity bijli bijlee light बिजली',
  rentals: 'rental rentals rent kiraya kiraye kiraaya किराया',
  dues: 'pending dues unpaid outstanding baki bakaya baaki बकाया बाकी',
  report: 'report annual yearly statement pdf saalana salana वार्षिक रिपोर्ट',
  donations: 'chanda donation donations collection contributions चंदा चन्दा दान',
  income: 'income aamdani kamai aaya आय आमदनी',
  expenses: 'expenses expense kharch kharcha khrch kharche खर्च',
  personal: 'receipts receipt payments rashid raseed rasid रसीद भुगतान',
}
const words = (s) => s.toLowerCase().match(/[\p{L}\p{M}0-9]+/gu) || []
function grams(s) {
  return new Set(Array.from(' ' + s).map((_, i) => (' ' + s + ' ').slice(i, i + 3)))
}
function classify(q) {
  let best = 0.54,
    match = ''
  for (const [intent, phrases] of Object.entries(examples)) {
    for (const token of words(q)) {
      if (token.length < 3) continue
      const a = grams(token)
      for (const word of words(phrases)) {
        const b = grams(word),
          score = (2 * [...a].filter((x) => b.has(x)).length) / (a.size + b.size)
        if (score > best) {
          best = score
          match = intent
        }
      }
    }
  }
  return match
}
const cash = (n) => '₹' + (n / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })
export function assistant(app, db) {
  app.post('/api/ask', async (req, res) => {
    const user = req.user
    await limit(db, 'assistant', user._id, 80)
    const q = clean(req.body.question, 240, true).toLowerCase(),
      intent = classify(q),
      staff = can(user, 'reports')
    const today = localTime().slice(0, 10)
    const year = q.match(/\b20\d\d\b/)?.[0] || today.slice(0, 4)
    const months = Number(
      q.match(/(?:last|past|pichhle|pichle|पिछले)\s+(\d+)/)?.[1] || (/six|छह/.test(q) ? 6 : 1)
    )
    const date = new Date(today + 'T00:00:00Z')
    date.setUTCMonth(date.getUTCMonth() - Math.min(35, Math.max(0, months - 1)), 1)
    const annual = intent === 'report' || /year|saal|साल/.test(q)
    const from = annual ? year + '-01-01' : date.toISOString().slice(0, 10),
      to = annual ? year + '-12-31' : today
    const fund = /madrasa|madarsa|मदरसा/.test(q) ? 'madrasa' : /masjid|मस्जिद/.test(q) ? 'masjid' : 'all'
    const scope = fund === 'all' ? {} : { fund }
    const answer = (text, link) => res.json({ answer: text, link })
    if (intent === 'dues') {
      const rows = await db
        .collection('dues')
        .find({ ...scope, ...(staff ? {} : { owner: user._id }) })
        .toArray()
      const owners = new Set()
      let total = 0
      for (const d of await balances(db, rows)) {
        const { outstanding } = d
        if (outstanding > 0) {
          owners.add(d.owner)
          total += outstanding
        }
      }
      return answer(
        (staff ? 'All households' : 'My household') +
          ' · ' +
          fund +
          ' · ' +
          owners.size +
          ' with outstanding bills · ' +
          cash(total) +
          ' due across all months.'
      )
    }
    if (!intent || (!staff && intent !== 'personal'))
      return answer(
        staff
          ? 'Try monthly income, pending dues, rental income, electricity expense or annual report.'
          : 'I can check your own pending dues and linked receipts. Committee figures require reporting permission.'
      )
    if (intent === 'report')
      return answer(
        fund + ' · Calendar year ' + year,
        '/api/staff/report/pdf?from=' + from + '&to=' + to + '&fund=' + fund
      )
    const filter = {
      status: 'posted',
      test: { $ne: true },
      ...scope,
      when: { $gte: from + 'T00:00', $lte: to + 'T23:59' },
    }
    if (intent === 'personal') {
      const ids = await db.collection('dues').distinct('_id', { owner: user._id })
      filter.$or = [{ payer: user._id }, { dueId: { $in: ids } }]
      filter.type = 'income'
    }
    if (intent === 'electricity')
      Object.assign(filter, { type: 'expense', purpose: /electricity|bijli|बिजली/i })
    if (intent === 'donations')
      Object.assign(filter, {
        type: 'income',
        purpose: /^(Donation|Chanda|House contribution|Friday|Sadaqah|Khairat|Zakat)/i,
      })
    if (intent === 'income' || intent === 'expenses') filter.type = intent === 'income' ? 'income' : 'expense'
    if (intent === 'rentals') filter.rentalId = { $exists: true }
    const rows = await db
      .collection('entries')
      .find(filter, { projection: { type: 1, paise: 1, purpose: 1, itemId: 1 } })
      .toArray()
    const range = from + ' — ' + to + ' · ' + fund + ' · '
    if (intent === 'rentals') {
      const items = new Map()
      for (const row of rows) {
        const name = row.purpose.startsWith('Rent • ')
          ? row.purpose.split(' ×')[0]
          : row.itemId || row.purpose
        items.set(name, (items.get(name) || 0) + (row.type === 'income' ? row.paise : -row.paise))
      }
      const first = [...items].sort((a, b) => b[1] - a[1])[0]
      if (!first) return answer(range + 'No rental payments.')
      const item = await db.collection('inventory').findOne({ _id: first[0] })
      return answer(range + 'Highest net rent · ' + (item?.name || first[0]) + ' · ' + cash(first[1]))
    }
    answer(
      range +
        intent +
        ' · ' +
        rows.length +
        ' posted records · ' +
        cash(rows.reduce((n, r) => n + r.paise, 0))
    )
  })
}
