import { ArrowDownLeft, ArrowUpRight, Wallet, ArrowRight, RefreshCw, CheckCircle2 } from 'lucide-react'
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
  const [revision, bump] = useState(0)
  const { data: d, error, loading } = useData('today', revision)
  const refresh = () => bump((x) => x + 1)
  useEffect(() => {
    const onReturn = () => {
      if (!document.hidden) refresh()
    }
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('online', onReturn)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('online', onReturn)
    }
  }, [])
  if (!d)
    return (
      <p role="status">
        {error || t('Loading', 'लोड हो रहा है')}{' '}
        {error && (
          <button className="btn outline" onClick={refresh}>
            Retry
          </button>
        )}
      </p>
    )
  const actions = []
  if (d.pending)
    actions.push([
      '/pay.html?review',
      t('Verify payments', 'भुगतान जाँचें'),
      d.pending,
      t('Match the amount and reference before issuing a receipt.', 'रसीद से पहले राशि और रेफरेंस मिलाएँ।'),
    ])
  for (const {
    _id: { fund, state },
    count,
    amount,
  } of d.expenses || [])
    actions.push([
      '/tools.html?tab=village&section=expense&account=' + fund + '&stage=' + state,
      nameOf(fund) +
        ' · ' +
        (state === 'Pending' ? t('Expense review', 'खर्च की जाँच') : t('Approved payouts', 'स्वीकृत भुगतान')),
      count,
      money(amount),
    ])
  for (const { fund, count, amount } of d.collections || [])
    if (count)
      actions.push([
        '/tools.html?tab=village&section=house&account=' + fund + '&only=due&period=' + d.today.slice(0, 7),
        nameOf(fund) + ' · ' + t('Homes with dues', 'बकाया घर'),
        count,
        money(amount) + ' · ' + t('Through this month', 'इस महीने तक'),
      ])
  if (d.recoveries)
    actions.push([
      '/tools.html?tab=security#requests',
      t('Account recovery', 'खाता रिकवरी'),
      d.recoveries,
      t('Verify member identity', 'सदस्य की पहचान जाँचें'),
    ])
  return (
    <section className="panel stack daily">
      <div className="line">
        <h2>{t('Today', 'आज')}</h2>
        <button className="btn outline" disabled={loading} onClick={refresh} aria-label="Refresh daily work">
          <RefreshCw size={16} />
          {d.today} IST
        </button>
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
      <div className="daily-actions">
        <h3>{t('Needs attention', 'ज़रूरी काम')}</h3>
        {!actions.length && (
          <p>
            <CheckCircle2 size={18} />{' '}
            {t(
              'No pending payments, expenses, household dues or recovery requests.',
              'कोई भुगतान, खर्च, बकाया या रिकवरी अनुरोध बाकी नहीं है।'
            )}
          </p>
        )}
        {actions.map(([href, title, n, hint]) => (
          <a key={href} href={href}>
            <b>{n}</b>
            <span>
              {title}
              <small>{hint}</small>
            </span>
            <ArrowRight size={18} />
          </a>
        ))}
      </div>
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
