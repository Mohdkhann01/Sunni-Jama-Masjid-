import { useState, useEffect } from 'react'
import { Photo } from '@/components/Photo.jsx'
import { useData } from '@/hooks/useData.js'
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
  const { data: rules, error: problem } = useData('methods', 0)
  const [method, setMethod] = useState(data.donations ? 'Razorpay' : 'Cash')
  useEffect(() => {
    if (rules && !data.donations && !rules.modes.includes(method)) setMethod(rules.modes[0] || '')
  }, [rules, method, data.donations])
  const online = method === 'Razorpay'
  const [sent, setSent] = useState('')
  const month = paying && new URLSearchParams(location.search).get('month')
  const initial = new URLSearchParams(location.search).get('fund')
  const [fund, choose] = useState(funds.includes(initial) ? initial : 'masjid')
  const dueId = paying && (month || new URLSearchParams(location.search).get('due'))
  const rentalId = paying && (dueId || new URLSearchParams(location.search).get('rent'))
  const [rental, setRental] = useState(null)
  const [amount, setAmount] = useState(''),
    [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false),
    [error, errorSet] = useState(''),
    [receipt, setReceipt] = useState(null)
  const [pending, setPending] = useState(null)
  useEffect(() => {
    if (!rentalId) return
    if (dueId) {
      api('community')
        .then((c) => {
          const bill = c.bills.find((d) => (month ? d.month === month : d._id === dueId) && d.fund === fund)
          if (!bill || bill.outstanding <= 0) throw Error('No unpaid contribution found.')
          setRental({ ...bill, item: bill.month, qty: 1, party: bill.label })
          setAmount(String(bill.outstanding / 100))
        })
        .catch((e) => errorSet(e.message))
      return
    }
    api('community')
      .then((result) => {
        const record = result.rentals.find((l) => l.fund === fund && l.id === rentalId)
        if (!record || record.outstanding <= 0) throw new Error(t('No unpaid rent found.', 'कोई बकाया नहीं।'))
        setRental(record)
        setAmount(String(Math.min(record.outstanding, 1000000000) / 100))
      })
      .catch((e) => errorSet(e.message))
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
    if ((online && !data.donations) || pending || busy || sent || (paying && !rental?.outstanding)) return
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
      if (!online) {
        const result = await api('confirmations', {
          ...form,
          mode: method,
          kind: dueId ? 'House' : rentalId ? 'Rent' : 'Donation',
        })
        setSent(result.id)
        setBusy(false)
        return
      }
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
  if (sent)
    return (
      <main className="wrap narrow">
        <section className="panel stack">
          <strong className="pstate pending">Pending · #{sent.slice(0, 8)}</strong>
          <h1>{t('Awaiting confirmation', 'पुष्टि बाकी है')}</h1>
          <p>
            {nameOf(fund)} · {method} · ₹{amount}
          </p>
          <p>
            {t(
              'The committee will check your payment. Your receipt will appear after approval. Do not pay again.',
              'समिति भुगतान जाँचेगी। स्वीकृति के बाद रसीद मिलेगी। दोबारा भुगतान न करें।'
            )}
          </p>
          <a href="/pay.html?review" className="btn primary">
            {t('View payment status', 'स्थिति देखें')}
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
                key={fund}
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
          <div className="stack-sm">
            <strong>{t('Payment method', 'भुगतान का तरीका')}</strong>
            <div className="methodgrid">
              {[
                ...(data.donations ? ['Razorpay'] : []),
                ...(rules?.modes ||
                  data.formOptions.modes || ['Cash', 'UPI', 'Bank transfer', 'Cheque', 'Other']),
              ].map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={method === m}
                  onClick={() => {
                    setMethod(m)
                    errorSet('')
                  }}
                >
                  {m === 'UPI' ? 'Direct UPI' : m}
                  <small>
                    {m === 'Razorpay'
                      ? t('Automatic receipt', 'तुरंत रसीद')
                      : t('Admin approval', 'एडमिन स्वीकृति')}
                  </small>
                </button>
              ))}
            </div>
          </div>
          {online ? (
            <Notice>
              {t(
                'Razorpay payments are confirmed automatically after capture. No admin approval needed.',
                'Razorpay भुगतान सफल होने पर रसीद अपने आप बनेगी।'
              )}
            </Notice>
          ) : (
            <>
              <Notice>
                {method === 'Cash'
                  ? t(
                      'Give cash to the committee first. Submit once and wait for confirmation.',
                      'पहले समिति को नकद दें। फिर एक बार जानकारी भेजें।'
                    )
                  : t(
                      'Pay the committee directly using its verified details. This form only reports an existing payment.',
                      'समिति के सत्यापित विवरण पर पहले भुगतान करें। यहाँ सिर्फ उसकी जानकारी भेजें।'
                    )}
              </Notice>
              {method !== 'Cash' && (
                <label>
                  {method === 'Other'
                    ? 'Method and payment reference'
                    : method === 'Cheque'
                      ? 'Cheque number'
                      : 'Transaction ID / UTR'}
                  <input key={method} required name="ref" maxLength={65} />
                </label>
              )}
              <label className="check-row">
                <input type="checkbox" required key={method} />
                {t('I have already made this payment.', 'मैंने यह भुगतान कर दिया है।')}
              </label>
            </>
          )}
          {method === 'UPI' && rules?.qr && (
            <div className="stack-sm">
              <img width="190" src={rules.qr} alt="Committee UPI QR" />
              <a href={rules.link + (amount ? '&am=' + encodeURIComponent(amount) : '')} className="link">
                Open UPI app →
              </a>
            </div>
          )}
          {method === 'Bank transfer' && <p>{rules?.bank}</p>}
          {!online && method !== 'Cash' && (
            <label>
              Payment screenshot (optional)
              <Photo name="proof" />
            </label>
          )}
          <Notice error>{problem}</Notice>
          {rules && !method && <Notice>All payment methods are currently disabled.</Notice>}
          <Consent checked={consent} onChange={setConsent} />
        </fieldset>
        <Notice error>{error}</Notice>
        {pending ? (
          <button type="button" className="btn primary" disabled={busy} onClick={() => confirm(pending)}>
            {t('Recheck payment', 'भुगतान फिर जाँचें')}
          </button>
        ) : (
          <button
            type="submit"
            className="btn primary"
            disabled={!method || (online && !data.donations) || busy || (!!rentalId && !rental?.outstanding)}
          >
            <LockKeyhole />
            {busy
              ? t('Processing…', 'कृपया रुकें…')
              : online
                ? t('Pay with Razorpay', 'Razorpay से भुगतान करें')
                : t('Submit for confirmation', 'पुष्टि के लिए भेजें')}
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
            else setReceipt(null)
          }}
        />
      )}
    </main>
  )
}
