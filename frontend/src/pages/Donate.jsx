import { useState, useEffect } from 'react'
import { HandHeart, LockKeyhole, ShieldCheck } from 'lucide-react'
import { api } from '@/api/client.js'
import { funds, t, nameOf, money } from '@/utils/display.js'
import { Notice, FundIcon, Select, Consent } from '@/components/Controls.jsx'
import { Receipt } from '@/components/Receipt.jsx'

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const js = document.createElement('script')
    js.src = 'https://checkout.razorpay.com/v1/checkout.js'
    js.onload = resolve
    js.onerror = () => reject(new Error('Could not load Razorpay Checkout.'))
    document.head.append(js)
  })
}
export function Donate({ data }) {
  const query = new URLSearchParams(location.search)
  if (['due', 'rent', 'month'].some((k) => query.has(k)))
    return (
      <main className="wrap">
        <a className="btn primary" href="/pay.html">
          Open Pay for house bills and rent →
        </a>
      </main>
    )
  if (query.get('campaign')) {
    if (data.showcaseLoading)
      return (
        <main className="wrap narrow" aria-busy="true">
          Checking campaign…
        </main>
      )
    const target = data.showcase?.find(
      (c) =>
        c.kind === 'campaigns' &&
        c._id === query.get('campaign') &&
        c.fund === query.get('fund') &&
        c.end >= new Date(Date.now() + 19800000).toISOString().slice(0, 10)
    )
    if (!target)
      return (
        <main className="wrap narrow stack">
          <Notice error>{data.showcaseError || 'This campaign is unavailable or closed.'}</Notice>
          <a className="btn outline" href="/">
            Back to home
          </a>
        </main>
      )
  }
  return <Checkout data={data} />
}
export function PayCheckout({ data }) {
  const q = new URLSearchParams(location.search)
  if (!q.get('month') && !q.get('rent') && !q.get('due'))
    return (
      <main className="wrap">
        <a href="/pay.html">Choose a bill</a>
      </main>
    )
  return <Checkout data={data} paying />
}
function Checkout({ data, paying = false }) {
  const available = data.donations
  const month = paying && new URLSearchParams(location.search).get('month')
  const initial = new URLSearchParams(location.search).get('fund')
  const [fund, choose] = useState(funds.includes(initial) ? initial : 'masjid')
  const dueId = paying && (month || new URLSearchParams(location.search).get('due'))
  const rentalId = paying && (dueId || new URLSearchParams(location.search).get('rent'))
  const [rental, setRental] = useState(null)
  const [amount, setAmount] = useState(() => {
      const value = new URLSearchParams(location.search).get('amount') || ''
      return !paying &&
        /^\d{1,8}(?:\.\d{1,2})?$/.test(value) &&
        Number(value) >= 1 &&
        Number(value) <= 10000000
        ? value
        : ''
    }),
    [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false),
    [error, errorSet] = useState(''),
    [receipt, setReceipt] = useState(null)
  const [pending, setPending] = useState(null)
  useEffect(() => {
    if (!rentalId) return
    let active = true
    api('community')
      .then((c) => {
        if (!active) return
        const records = dueId
          ? c.bills.filter((d) => (month ? d.month === month : d._id === dueId) && d.fund === fund)
          : c.rentals.filter((l) => l.fund === fund && l.id === rentalId)
        if (records.length !== 1) throw Error(t('Select a specific bill from Pay.', 'भुगतान पेज से सही बिल चुनें।'))
        const record = records[0]
        if (record.awaiting)
          throw Error(
            t(
              'Payment is awaiting confirmation. Do not pay again.',
              'भुगतान की पुष्टि बाकी है। दोबारा भुगतान न करें।'
            )
          )
        if (record.outstanding <= 0) throw Error(t('This bill is already paid.', 'इस बिल का भुगतान हो चुका है।'))
        setRental(dueId ? { ...record, item: record.month, qty: 1, party: record.label } : record)
        setAmount(String(Math.min(record.outstanding, 1000000000) / 100))
      })
      .catch((e) => {
        if (active) errorSet(e.message)
      })
    return () => {
      active = false
    }
  }, [rentalId, fund, month, dueId])
  async function confirm(payment) {
    errorSet('')
    setBusy(true)
    setPending(payment)
    try {
      const entry = await api('payments/verify', payment)
      if (rentalId)
        setRental((current) =>
          current ? { ...current, outstanding: Math.max(0, current.outstanding - entry.paise) } : current
        )
      setReceipt({ entry, download: { token: payment.token, id: payment.razorpay_order_id } })
      setPending(null)
      setAmount('')
    } catch (e) {
      errorSet(
        e.message +
          ' ' +
          t('Keep this payment ID and do not pay again. ', 'दोबारा भुगतान न करें। भुगतान आईडी ') +
          payment.razorpay_payment_id
      )
    } finally {
      setBusy(false)
    }
  }
  async function start(ev) {
    ev.preventDefault()
    if (!available || pending || busy || receipt || (paying && !rental?.outstanding)) return
    setBusy(true)
    errorSet('')
    try {
      const form = {
        ...Object.fromEntries(new FormData(ev.currentTarget)),
        fund,
        amount,
        consent,
        ...(dueId ? { dueId: rental._id, purpose: 'Other' } : rentalId ? { rentalId, purpose: 'Other' } : {}),
      }
      const phone = form.phone
        .trim()
        .replace(/[ ()-]/g, '')
        .replace(/^(?:\+91|91)(?=\d{10}$)/, '')
      if (!/^[6-9]\d{9}$/.test(phone))
        throw new Error(t('Enter a valid Indian mobile number.', 'सही मोबाइल नंबर दर्ज करें।'))
      if (!form.party.trim()) throw new Error(t('Enter a name.', 'नाम दर्ज करें।'))
      await loadRazorpay()
      const order = await api('payments/order', form)
      const widget = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: 'INR',
        name: data.org[fund],
        description:
          nameOf(fund) + ' • ' + (dueId ? 'House contribution' : rentalId ? 'Rental payment' : form.purpose),
        theme: { color: '#076348' },
        prefill: { name: form.party.trim(), contact: '+91' + phone },
        handler: (r) => confirm({ ...r, token: order.token }),
        modal: { ondismiss: () => setBusy(false) },
      })
      widget.open()
    } catch (e) {
      errorSet(e.message)
      setBusy(false)
    }
  }
  if (paying && !rental)
    return (
      <main className="wrap narrow">
        <section className="panel stack">
          <Notice error={!!error}>{error || t('Checking balance…', 'बकाया जाँच रहे हैं…')}</Notice>
          <a className="btn outline" href="/pay.html">
            {t('Back to bills', 'बिल देखें')}
          </a>
        </section>
      </main>
    )
  if (!available)
    return (
      <main className="wrap narrow">
        <section className="panel stack">
          <h1>{paying ? t('Pay dues & rent', 'बकाया भुगतान') : t('Donate', 'दान')}</h1>
          <Notice>
            {t(
              'Razorpay is currently unavailable. For cash or direct UPI, contact the administrator for a receipt.',
              'ऑनलाइन भुगतान अभी बंद है। नकद या सीधे UPI भुगतान की रसीद के लिए एडमिन से संपर्क करें।'
            )}
          </Notice>
          <a className="btn outline" href={paying ? '/pay.html' : '/'}>
            {paying ? t('Back to bills', 'बिल देखें') : t('Home', 'होम')}
          </a>
        </section>
      </main>
    )
  return (
    <main className="wrap narrow">
      <div className="titlegroup">
        <span className="icon-tile">
          <HandHeart />
        </span>
        <div>
          <h1>
            {dueId
              ? 'House contribution'
              : rentalId
                ? t('Pay rent', 'किराया भुगतान')
                : t('Make a donation', 'दान करें')}
          </h1>
          <p>
            {data.org.masjid} · {data.org.village}
          </p>
        </div>
      </div>
      <form onSubmit={start} className="panel stack">
        <p>
          {t(
            'Enter your name, mobile number and the amount you want to pay.',
            'नाम, मोबाइल नंबर और अपनी पसंद की राशि भरें।'
          )}
        </p>
        {paying && (
          <a className="link" href="/pay.html">
            ← {t('Back to bills', 'बिल देखें')}
          </a>
        )}
        <fieldset className="stack donation-fields" disabled={busy || !!pending}>
          {rentalId ? (
            <Notice>
              {rental
                ? nameOf(fund) +
                  ' · ' +
                  rental.item +
                  (dueId ? '' : ' × ' + rental.qty) +
                  ' · ' +
                  rental.party +
                  ' · ' +
                  money(rental.outstanding) +
                  ' ' +
                  t('due', 'बाकी')
                : error || t('Checking balance…', 'बकाया जाँच रहे हैं…')}
            </Notice>
          ) : (
            <div className="stack-sm">
              <strong>{t('Choose a fund', 'फंड चुनें')}</strong>
              <div className="choices">
                {funds.map((f) => (
                  <button key={f} type="button" aria-pressed={f === fund} onClick={() => choose(f)}>
                    <FundIcon fund={f} />
                    {nameOf(f)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="stack-sm">
            <label>
              {t('Amount in rupees', 'राशि रुपये में')}
              <input
                type="number"
                min="1"
                step="0.01"
                max={rental ? Math.min(10000000, rental.outstanding / 100) : 10000000}
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="₹"
                required
              />
            </label>
            <div className="choices">
              {[100, 500, 1000, 2000]
                .filter((n) => !rental || n * 100 <= rental.outstanding)
                .map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={amount === String(n)}
                    onClick={() => setAmount(String(n))}
                  >
                    {money(n * 100)}
                  </button>
                ))}
            </div>
          </div>
          {!rentalId && (
            <label>
              Campaign (optional)
              <select
                name="campaign"
                key={fund + ':' + data.showcaseLoading}
                defaultValue={new URLSearchParams(location.search).get('campaign') || ''}
              >
                <option value="">General contribution</option>
                {data.showcase
                  ?.filter(
                    (c) =>
                      c.kind === 'campaigns' &&
                      c.fund === fund &&
                      c.end >= new Date(Date.now() + 19800000).toISOString().slice(0, 10)
                  )
                  .map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {!rentalId && (
            <label>
              {t('Purpose', 'उद्देश्य')}
              <Select key={fund} name="purpose" required>
                {data.formOptions.purposes[fund].income
                  .filter((p) => p !== 'Shop Rent')
                  .map((p) => (
                    <option key={p}>{p}</option>
                  ))}
              </Select>
            </label>
          )}
          <div className="columns">
            <label>
              {rentalId ? t('Payer name', 'भुगतान करने वाले का नाम') : t('Donor name', 'दान देने वाले का नाम')}
              <input
                name="party"
                defaultValue={data.user?.fullName || ''}
                required
                maxLength="75"
                autoComplete="name"
              />
            </label>
            <label>
              {t('Mobile number', 'मोबाइल नंबर')}
              <input
                type="tel"
                name="phone"
                defaultValue={data.user?.fullName ? data.user.name : ''}
                required
                maxLength="17"
                placeholder="+91"
                autoComplete="tel"
              />
            </label>
          </div>
          <label className="check-row">
            <input name="anonymous" type="checkbox" />
            {t('Hide my name in public lists', 'सार्वजनिक सूची में मेरा नाम छुपाएँ')}
          </label>
          <Notice>
            {t(
              'Pay through Razorpay. Your receipt is issued automatically after payment confirmation.',
              'Razorpay से भुगतान करें। भुगतान की पुष्टि होते ही रसीद अपने आप बनेगी।'
            )}
          </Notice>
          {data.test && <Notice error>Razorpay test mode · No real money will be collected.</Notice>}
          <Consent checked={consent} onChange={setConsent} />
        </fieldset>
        <Notice error>{error}</Notice>
        <a className="link" href="/pay.html#mine">
          {t('Payment status', 'भुगतान की स्थिति')} →
        </a>
        {pending ? (
          <button type="button" className="btn primary" disabled={busy} onClick={() => confirm(pending)}>
            {t('Recheck payment', 'भुगतान फिर जाँचें')}
          </button>
        ) : (
          <button
            type="submit"
            className="btn primary"
            disabled={!available || busy || (!!rentalId && !rental?.outstanding)}
          >
            <LockKeyhole />
            {busy ? t('Processing…', 'कृपया रुकें…') : t('Pay with Razorpay', 'Razorpay से भुगतान करें')}
          </button>
        )}
        <small className="center">
          <ShieldCheck size={16} />
          {t(
            'Your mobile number stays private. Anyone with the receipt ID can verify your name, date and amount.',
            'फ़ोन नंबर निजी रहेगा। रसीद आईडी से नाम, राशि और तारीख की जाँच हो सकती है।'
          )}
        </small>
      </form>
      {receipt && (
        <Receipt
          {...receipt}
          close={() => {
            if (rentalId) location.replace('/pay.html')
            else location.replace('/pay.html#mine')
          }}
        />
      )}
    </main>
  )
}
