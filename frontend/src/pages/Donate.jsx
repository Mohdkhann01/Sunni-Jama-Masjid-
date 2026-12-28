import { useState, useEffect } from 'react'
import { HandHeart, LockKeyhole, ShieldCheck } from 'lucide-react'
import { api } from '@/api/client.js'
import { funds, t, nameOf, money } from '@/utils/display.js'
import { Notice, FundIcon, Select, Consent } from '@/components/Controls.jsx'

import { useRef } from 'react'
import { ArrowLeft, ArrowRight, Copy, X, Smartphone, QrCode } from 'lucide-react'
import './checkout.css'

function UpiCheckout({ quote, close, busy, error, start, utr, setUtr }) {
  const modal = useRef(null)
  const [verify, next] = useState(false)
  const [copy, setCopy] = useState('')
  const [showQR, toggle] = useState(true)
  useEffect(() => {
    const el = modal.current
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    modal.current.scrollTop = 0
    if (verify) modal.current.querySelector('input')?.focus()
  }, [verify])
  async function copyId() {
    try {
      await navigator.clipboard.writeText(quote.receiver)
      setCopy('Copied')
    } catch {
      setCopy('Select the ID to copy it manually')
    }
  }
  return (
    <dialog
      id="upi-step"
      ref={modal}
      aria-labelledby="checkout-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="up-order">
        <div className="up-top">
          <span>
            <img width="34" height="34" src="/mark.svg" alt="" />
            {quote.payee}
          </span>
          <button type="button" disabled={busy} aria-label="Close checkout" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <p>
          {nameOf(quote.form.fund)} ·{' '}
          {quote.form.dueId ? 'House dues' : quote.form.rentalId ? 'Rent' : quote.form.purpose}
        </p>
        <strong>{money(quote.amount)}</strong>
        <div className="up-line">
          <span>1 · {t('Pay', 'भुगतान')}</span>
          <span className={verify ? '' : 'up-dim'}>2 · {t('Reference', 'संदर्भ')}</span>
          <span className="up-dim">3 · {t('Receipt', 'रसीद')}</span>
        </div>
      </div>
      <form onSubmit={verify ? start : (e) => e.preventDefault()} className="up-body">
        <h2 id="checkout-title">
          {verify ? t('Enter UPI reference', 'UPI संदर्भ भरें') : t('Pay with UPI', 'UPI से भुगतान करें')}
        </h2>
        <div className="up-id">
          <span>{quote.receiver}</span>
          <button type="button" onClick={copyId} aria-label="Copy UPI ID">
            <Copy size={16} />
          </button>
        </div>
        {copy && <small role="status">{copy}</small>}
        {!verify ? (
          <>
            <a className="btn primary" href={quote.link}>
              <Smartphone size={18} />
              {t('Open UPI app', 'UPI ऐप खोलें')}
            </a>
            <small>Google Pay · PhonePe · Paytm · Other UPI apps</small>
            <button
              className="up-toggle"
              type="button"
              aria-expanded={showQR}
              onClick={() => toggle(!showQR)}
            >
              <QrCode size={18} />
              {showQR ? t('Hide QR code', 'QR कोड छुपाएँ') : t('Show QR code', 'QR कोड देखें')}
            </button>
            {showQR && <img className="up-qr" alt="Scan this UPI QR to pay" src={quote.qr} />}
            <small>
              {t(
                'Check the payee and amount in your app. Enter your PIN only in the UPI app.',
                'ऐप में नाम और राशि जाँचें। PIN सिर्फ़ UPI ऐप में डालें।'
              )}
            </small>
            <button type="button" className="btn outline" onClick={() => next(true)}>
              {t('Already paid? Enter UTR', 'भुगतान हो गया? UTR भरें')} <ArrowRight size={17} />
            </button>
          </>
        ) : (
          <>
            <label>
              UPI reference (12-digit UTR)
              <input
                required
                autoComplete="off"
                inputMode="numeric"
                maxLength={12}
                pattern="[0-9]{12}"
                value={utr}
                onChange={(e) => setUtr(e.target.value.replace(/\D/g, ''))}
                placeholder="Enter after paying"
              />
            </label>
            <small>
              {t(
                'Open transaction details in your UPI app. Copy the 12-digit UPI reference, not your PIN.',
                'UPI ऐप में भुगतान की जानकारी खोलकर 12 अंकों का UTR कॉपी करें।'
              )}
            </small>
            <Notice>
              {t(
                'The committee will verify the bank credit before issuing your receipt. Do not pay twice.',
                'बैंक में पुष्टि के बाद रसीद मिलेगी। दोबारा भुगतान न करें।'
              )}
            </Notice>
            <Notice error>{error}</Notice>
            <button type="submit" className="btn primary" disabled={busy || utr.length !== 12}>
              {busy ? 'Please wait…' : t('Submit for verification', 'जाँच के लिए भेजें')}
            </button>
            <button type="button" className="up-toggle" disabled={busy} onClick={() => next(false)}>
              <ArrowLeft size={16} /> Back to QR
            </button>
          </>
        )}
      </form>
    </dialog>
  )
}
function Track({ token }) {
  const [row, set] = useState(null),
    [error, fail] = useState('')
  async function refresh() {
    fail('')
    try {
      set(await api('upi/status', { token }))
    } catch (e) {
      fail(e.message)
    }
  }
  useEffect(() => {
    refresh()
  }, [])
  useEffect(() => {
    if (!['pending', 'processing'].includes(row?.state)) return
    const timer = setInterval(() => {
      if (!document.hidden) refresh()
    }, 15000)
    return () => clearInterval(timer)
  }, [row?.state])
  return (
    <main className="wrap narrow">
      <section className="panel stack">
        <h1 aria-live="polite">
          {row?.state === 'confirmed'
            ? 'Payment confirmed'
            : row?.state === 'rejected'
              ? 'Payment rejected'
              : row
                ? 'Awaiting admin verification'
                : 'Payment status'}
        </h1>
        {row && (
          <strong>
            {nameOf(row.fund)} · {money(row.amount)}
          </strong>
        )}
        <Notice error>{error}</Notice>
        {row?.receipt ? (
          <a className="btn primary" href={'/api/copy/' + row.receipt + '/pdf'}>
            Download receipt · {row.receipt}
          </a>
        ) : (
          <>
            <p>
              {row?.reason ||
                'The committee checks your UTR against the bank statement before issuing a receipt. Do not pay again.'}
            </p>
            {['pending', 'processing'].includes(row?.state) && (
              <small>Checking for updates every 15 seconds while this page is open.</small>
            )}
            <button className="btn primary" onClick={refresh}>
              Refresh status
            </button>
          </>
        )}
        <label>
          Save this private link to check later
          <input readOnly value={location.href} onFocus={(e) => e.target.select()} />
        </label>
        <a href="/contact.html">Contact committee</a>
      </section>
    </main>
  )
}

export function Donate({ data }) {
  const query = new URLSearchParams(location.search)
  if (location.hash.startsWith('#track=')) return <Track token={location.hash.slice(7)} />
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
    [utr, setUtr] = useState('')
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
  async function start(ev) {
    ev.preventDefault()
    if (!available || busy || (paying && !rental?.outstanding)) return
    setBusy(true)
    errorSet('')
    try {
      if (pending) {
        const result = await api('upi/submit', { ...pending.form, receiver: pending.receiver, utr })
        history.replaceState(null, '', '/donate.html#track=' + result.token)
        location.reload()
        return
      }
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
      const result = await api('upi/quote', form)
      setPending({ ...result, form })
    } catch (e) {
      errorSet(e.message)
    } finally {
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
              'Direct UPI is currently unavailable. For cash or direct UPI, contact the administrator for a receipt.',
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
          {t('Enter your details to generate the payment QR.', 'नाम, मोबाइल नंबर और अपनी पसंद की राशि भरें।')}
        </p>
        {paying && (
          <a className="link" href="/pay.html">
            ← {t('Back to bills', 'बिल देखें')}
          </a>
        )}
        <fieldset
          className="stack donation-fields"
          hidden={!!pending}
          style={pending ? { display: 'none' } : undefined}
          disabled={busy || !!pending}
        >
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
                defaultValue={/^\d{10}$/.test(data.user?.name || '') ? data.user.name : ''}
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

          <Consent checked={consent} onChange={setConsent} />
        </fieldset>
        <Notice>
          {t(
            'The admin checks the bank credit before issuing your receipt.',
            'बैंक में भुगतान की पुष्टि के बाद ही रसीद बनेगी।'
          )}
        </Notice>
        <Notice error>{error}</Notice>
        <button
          type="submit"
          className="btn primary"
          disabled={busy || !available || (paying && !rental?.outstanding)}
        >
          <LockKeyhole />
          {busy ? 'Please wait…' : t('Continue to UPI', 'UPI से भुगतान करें')}
        </button>
        {data.user && (
          <a className="link" href="/pay.html?review">
            Payment status →
          </a>
        )}
        <small>
          <ShieldCheck size={16} /> Your mobile stays private. Anyone with your receipt ID can verify the
          name, amount and date.
        </small>
      </form>
      {pending && (
        <UpiCheckout
          quote={pending}
          close={() => {
            setPending(null)
            setUtr('')
            errorSet('')
          }}
          {...{ busy, error, start, utr, setUtr }}
        />
      )}
    </main>
  )
}
