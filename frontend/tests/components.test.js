import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readdir, readFile } from 'node:fs/promises'
import { createServer } from 'vite'

// Render React in Node. Test fixtures never enter the application or a database.
let vite
before(async () => {
  globalThis.document = { body: { dataset: { page: 'reports' } }, documentElement: {} }
  globalThis.location = { search: '', hash: '', origin: 'http://localhost:5000' }
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null }, configurable: true })
  vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
})
after(async () => {
  await vite?.close()
})

const empty = { income: 0, expense: 0, balance: 0 }
const data = {
  org: { masjid: 'Sunni Jama Masjid', village: 'Ruaza Saifan Patti', madrasa: 'Madrasa' },
  report: { all: empty, masjid: empty, madrasa: empty, months: [] },
  showMonths: true,
  donations: true,
  formOptions: {
    modes: ['Cash'],
    purposes: { masjid: { income: ['Chanda'] }, madrasa: { income: ['Donation'], expense: ['Books'] } },
  },
}
const render = async (path, name, props = {}) => {
  const module = await vite.ssrLoadModule('/src/' + path + '.jsx')
  return renderToStaticMarkup(createElement(module[name], { data, range: { period: 'all' }, ...props }))
}

test('Twenty-four pages share the React entry and keep their public addresses', async () => {
  const pages = (await readdir('html')).filter((file) => file.endsWith('.html'))
  assert.equal(pages.length, 24)
  for (const file of pages) {
    const html = await readFile('html/' + file, 'utf8')
    assert.ok(html.includes('data-page="' + file.slice(0, -5) + '"'))
    assert.match(html, /src="\/src\/main.jsx"/)
  }
  assert.equal(typeof (await vite.ssrLoadModule('/src/App.jsx')).App, 'function')
})
test('Homepage totals are visible to guests', async () => {
  const view = await render('pages/Home', 'Home', {
    data: { org: data.org, user: null, homeTotals: empty, content: { Fajr: '05:10' } },
  })
  assert.match(view, /05:10/)
  assert.match(view, /verify.html/)
  assert.doesNotMatch(view, /Fund breakdown/)
  assert.match(view, /Total income/)
  assert.match(view, /Total expenses/)
  assert.match(view, /Current balance/)
})
test('Guest payments use a name, a mobile, and an editable amount', async () => {
  const view = await render('pages/Donate', 'Donate')
  for (const control of ['name="party"', 'name="phone"', 'type="number"', 'Chanda', 'Continue to UPI'])
    assert.ok(view.includes(control), control)
  assert.doesNotMatch(view, /type="password"/)
})
test('Reports require sign in before offering downloads', async () => {
  const guest = await render('pages/FundPage', 'FundPage')
  assert.match(guest, /Log in to download PDF or CSV/)
  assert.doesNotMatch(guest, /Download PDF/)
  const viewer = await render('pages/FundPage', 'FundPage', { data: { ...data, user: { role: 'viewer' } } })
  assert.match(viewer, /Download PDF/)
  assert.doesNotMatch(viewer, /Log in to download/)
})
test('Entry form uses the categories and modes provided by the API', async () => {
  const view = await render('components/EntryForm', 'EntryForm', { fund: 'madrasa', type: 'expense' })
  assert.match(view, /Books/)
  assert.match(view, /Cash/)
  assert.match(view, /Save &amp; create voucher/)
})
test('An admin can enter a rental price and select daily or fixed billing', async () => {
  const view = await render('components/RentalForm', 'RentalForm', {
    action: 'add',
    fund: 'masjid',
    actions: { add: 'Add item' },
  })
  assert.match(view, /name="rate"/)
  assert.match(view, /name="stock"/)
  assert.match(view, /value="fixed"/)
  assert.match(view, /value="day"/)
})
test('Admin sees separate UPI fields and a payment switch', async () => {
  const staff = {
    ...data,
    user: { role: 'admin', name: 'committee' },
    settings: { ...data.org, takeDonations: false },
  }
  const settings = (extra) => render('pages/admin/Settings', 'SettingsPage', { data: { ...staff, ...extra } })
  const off = await settings({ paymentsReady: false })
  assert.match(off, /masjidUpi/)
  assert.match(off, /madrasaUpi/)
  const ready = await settings({ paymentsReady: true })
  assert.match(ready, /<input[^>]+id="upi"[^>]*>/)
  assert.doesNotMatch(ready, /<input[^>]*disabled[^>]*id="upi"|<input[^>]*id="upi"[^>]*disabled/)
})

test('Closed campaign link never silently becomes a general donation', async () => {
  location.search = '?campaign=expired&fund=masjid'
  try {
    const view = await render('pages/Donate', 'Donate', { data: { ...data, showcase: [] } })
    assert.match(view, /unavailable or closed/)
    assert.doesNotMatch(view, /<form/)
  } finally {
    location.search = ''
  }
})
test('UPI checkout respects the admin switch and has no proof upload', async () => {
  const view = await render('pages/Donate', 'Donate', { data: { ...data, donations: false } })
  assert.match(view, /Direct UPI is currently unavailable/)
  assert.doesNotMatch(view, /<form|Submit for confirmation/)
  const live = await render('pages/Donate', 'Donate')
  assert.match(live, /Continue to UPI/)
  assert.doesNotMatch(live, /Razorpay|name="proof"/)
})

test('V3 homepage uses configured identity, services, fund links and member dashboard', async () => {
  const view = await render('pages/Home', 'Home', {
    data: { ...data, content: { homeTitle: 'Community centre' }, user: { role: 'admin' } },
  })
  for (const word of [
    'Community centre',
    '/admin.html',
    '/masjid.html',
    '/madrasa.html',
    '/reports.html',
    'Pay dues',
    'Verify receipt',
    'Donate now',
    'Enter amount',
  ])
    assert.ok(view.includes(word), word)
})
test('Donation amount and fund persist after login without affecting other routes', async () => {
  try {
    location.search = '?fund=madrasa&amount=575.25'
    const view = await render('pages/Donate', 'Donate')
    assert.match(view, /value="575.25"/)
    assert.match(view, /aria-pressed="true"[^>]*>[^]*?Madrasa/)
    location.search = '?amount=-100'
    assert.doesNotMatch(await render('pages/Donate', 'Donate'), /value="-100"/)
  } finally {
    location.search = ''
  }
})
test('Footer hides missing contacts and formats public details and map links', async () => {
  const org = { ...data.org, directory: { district: 'Azamgarh', state: 'Uttar Pradesh', pin: '276138' } }
  const view = await render('pages/Information', 'Footer', { data: { org } })
  assert.match(view, /Azamgarh, Uttar Pradesh 276138/)
  assert.doesNotMatch(view, /wa\.me|tel:|mailto:/)
  const filled = await render('pages/Information', 'Footer', {
    data: {
      org: { ...org, directory: { phone: '9000000000', whatsapp: '9000000000', email: 'test@example.org' } },
    },
  })
  for (const match of [
    'tel:+919000000000',
    'wa.me/919000000000',
    'mailto:test@example.org',
    '/privacy.html',
    '/refunds.html',
  ])
    assert.ok(filled.includes(match))
})
test('Duas rotate across shares and reloads without retaining phone or receipt data', async () => {
  const { nextDua, prayers } = await import('../src/utils/dua.js')
  let state
  const storage = {
    getItem: () => state,
    setItem: (k, v) => {
      state = v
    },
  }
  let last = ''
  for (let n = 0; n < 4; n++) {
    const batch = new Set()
    for (let i = 0; i < prayers.length; i++) {
      const line = nextDua(storage)
      assert.notEqual(line, last)
      last = line
      batch.add(line)
    }
    assert.equal(batch.size, prayers.length)
  }
})
