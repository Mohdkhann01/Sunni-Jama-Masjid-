import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react'
import { useState, useEffect } from 'react'
import { api } from '@/api/client.js'
import { useData } from '@/hooks/useData.js'
import { money, t, nameOf } from '@/utils/display.js'
const states = {
  Paid: t('Paid', 'भुगतान हुआ'),
  Failed: t('Failed', 'असफल'),
  Pending: t('Pending', 'लंबित'),
  Refunded: t('Refunded', 'राशि वापस'),
  'Partially refunded': t('Partially refunded', 'आंशिक वापसी'),
}
export function Payments({ pdf, reload }) {
  const [rows, set] = useState([]),
    [busy, wait] = useState(true),
    [error, fail] = useState(''),
    [revision, refresh] = useState(0)
  useEffect(() => {
    let active = true
    const recheck = () => refresh((n) => n + 1)
    window.addEventListener('online', recheck)
    wait(true)
    fail('')
    async function load() {
      try {
        const path = 'payments/history'
        let list = await api(path, revision ? {} : undefined)
        const hadPending = list.some((r) => r.state === 'Pending')
        if (
          !revision &&
          list.some((r) => r.state === 'Pending' && Date.now() - Date.parse(r.created) < 86400000) &&
          active
        )
          list = await api(path, {})
        if (active) {
          set(list)
          if (revision || hadPending) reload((n) => n + 1)
        }
      } catch (e) {
        if (active) fail(e.message)
      } finally {
        if (active) wait(false)
      }
    }
    load()
    return () => {
      active = false
      window.removeEventListener('online', recheck)
    }
  }, [revision, reload])
  if (!busy && !error && !rows.length) return null
  return (
    <section className="panel stack">
      <div className="line">
        <h3>Previous transactions · {t('Payment status', 'भुगतान की स्थिति')}</h3>
        <button className="btn outline" disabled={busy} onClick={() => refresh((n) => n + 1)}>
          {busy ? t('Loading', 'लोड हो रहा है') : t('Recheck payment', 'भुगतान फिर जाँचें')}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!busy && !error && !rows.length && (
        <p>{t('No earlier gateway payments.', 'ऑनलाइन भुगतान यहाँ दिखेंगे।')}</p>
      )}
      {rows.some((x) => x.state === 'Pending' || x.review) && (
        <strong>
          {t(
            'If debited, do not pay again. Share the order ID with the committee.',
            'पैसे कटे हैं तो फिर भुगतान न करें। समिति को ऑर्डर आईडी दें।'
          )}
        </strong>
      )}
      {rows.map((r) => (
        <div className="line paystate" key={r.order}>
          <div>
            <strong>
              {nameOf(r.fund)} · {money(r.amount)}
            </strong>
            <br />
            <small>
              {new Date(r.created).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} · {r.order}
            </small>
          </div>
          <b>
            {states[r.state]} {r.returned > 0 && money(r.returned)}{' '}
            {r.review && t('Needs review', 'जाँच आवश्यक')}
          </b>
          {r.receipt && pdf(r.receipt)}
        </div>
      ))}
    </section>
  )
}
export function Today() {
  const { data: d, error } = useData('today')
  if (!d) return <p>{error || t('Loading', 'लोड हो रहा है')}</p>
  return (
    <section className="panel stack daily">
      <div className="line">
        <h2>{t('Today', 'आज')}</h2>
        <small>{d.today} IST</small>
      </div>
      <div className="daygrid">
        {[
          [t('Income', 'आमदनी'), d.income],
          [t('Expenses', 'खर्च'), d.expense],
          [t('Current balance', 'वर्तमान शेष'), d.balance],
        ].map(([k, v], i) => {
          const Icon = [ArrowDownLeft, ArrowUpRight, Wallet][i]
          return (
            <div key={k}>
              <Icon size={21} aria-hidden="true" />
              {k}
              <strong>{money(v)}</strong>
            </div>
          )
        })}
      </div>
      {d.failed > 0 && (
        <a href="/tools.html?tab=security">
          {t('Failed logins in 24 hours', '24 घंटे में असफल लॉगिन')} · {d.failed}
        </a>
      )}
      {d.review > 0 && (
        <strong>
          {t('Payments to review', 'जाँच के लिए भुगतान')} · {d.review}
          <small className="paystate"> · {d.flagged.join(' · ')}</small>
        </strong>
      )}
      {d.pending > 0 && (
        <a href="/pay.html?review">
          {t('Pending', 'लंबित')} · {d.pending} →
        </a>
      )}
      <small>
        {t('Last verified backup', 'अंतिम सत्यापित बैकअप')} ·{' '}
        {d.backup ? new Date(d.backup).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : '—'}
      </small>
    </section>
  )
}
export function Warmup() {
  const [slow, show] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => show(true), 4500)
    return () => clearTimeout(id)
  }, [])
  return (
    <div className="warming" role="status">
      {slow
        ? t('Server is starting. Please wait…', 'सर्वर शुरू हो रहा है। कृपया प्रतीक्षा करें…')
        : t('Loading', 'लोड हो रहा है')}
      <i />
      <i />
      <i />
    </div>
  )
}
