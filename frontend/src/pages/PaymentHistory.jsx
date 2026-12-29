import { useState, useEffect } from 'react'
import { api } from '@/api/client.js'
import { useData } from '@/hooks/useData.js'
import { money, t, nameOf } from '@/utils/display.js'
import { Notice } from '@/components/Controls.jsx'
import { Receipt } from '@/components/Receipt.jsx'
export function PaymentHistory({ data }) {
  const admin = data.user.role === 'admin' || data.user.rights?.includes('review')
  const [query, search] = useState(''),
    [fund, scope] = useState('')
  const [revision, refresh] = useState(0),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(''),
    [entry, show] = useState(null),
    [filter, select] = useState(admin ? 'pending' : 'all')
  const { data: list, error: issue, loading } = useData('confirmations', revision)
  const reload = () => refresh((n) => n + 1)
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) reload()
    }, 30000)
    return () => clearInterval(timer)
  }, [])
  async function decide(row, decision) {
    if (busy) return
    fail('')
    setBusy(true)
    try {
      const result = await api(
        'confirmations/' + row.id,
        { decision },
        { ...row, amount: money(row.amount), fund: nameOf(row.fund) }
      )
      if (result.entry) show(result.entry)
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
      reload()
    }
  }
  const visible = list
    ?.filter(
      (r) =>
        (!fund || r.fund === fund) &&
        [r.id, r.party, r.phone, r.ref, r.label, r.receipt, r.amount / 100]
          .join(' ')
          .toLowerCase()
          .includes(query.toLowerCase().trim())
    )
    .filter(
      (r) =>
        filter === 'all' ||
        (filter === 'pending' ? ['pending', 'processing'].includes(r.state) : r.state === filter)
    )
  return (
    <main className="wrap stack">
      <div className="line">
        <h1>{admin ? t('Confirm payments', 'भुगतान की पुष्टि') : t('Payment status', 'भुगतान की स्थिति')}</h1>
        <button className="btn outline" disabled={loading} onClick={reload}>
          {t('Refresh', 'अपडेट')}
        </button>
      </div>
      <div className="flowlinks">
        <a href="/pay.html">← {t('Pay', 'भुगतान')}</a>
        <a href={admin ? '/receipts.html' : '/pay.html#mine'}>{t('Receipts', 'रसीदें')}</a>
      </div>
      <Notice>
        {admin
          ? 'Verify the money received against your cash or bank records. Confirm here only once. Do not create a second manual entry.'
          : 'Check your UPI requests here. Receipts appear after admin verification.'}
      </Notice>
      <div className="review-filters">
        <input
          type="search"
          aria-label="Search payments"
          placeholder={admin ? 'Name, mobile, UTR or amount' : 'Receipt, reference or amount'}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="Filter by fund" value={fund} onChange={(e) => scope(e.target.value)}>
          <option value="">Both funds</option>
          {['masjid', 'madrasa'].map((k) => (
            <option key={k} value={k}>
              {nameOf(k)}
            </option>
          ))}
        </select>
      </div>
      {admin && visible?.length > 0 && (
        <strong role="status">
          {visible.length} awaiting review · {money(visible.reduce((n, r) => n + r.amount, 0))}
        </strong>
      )}
      {!admin && (
        <div className="flowlinks">
          {['all', 'pending', 'confirmed', 'rejected'].map((k) => (
            <button key={k} aria-pressed={filter === k} onClick={() => select(k)}>
              {k.toUpperCase()}
            </button>
          ))}
        </div>
      )}
      {(error || issue) && <Notice error>{error || issue}</Notice>}
      {!list && loading && <p>Loading…</p>}
      {visible?.length === 0 && (
        <p>
          {query || fund
            ? 'No matching payments.'
            : admin
              ? 'No payments waiting for confirmation.'
              : 'No submissions in this view.'}
        </p>
      )}
      {visible?.map((r) => (
        <article className="panel stack-sm reviewrow" key={r.id}>
          <div className="line">
            <h2>
              {money(r.amount)} · {r.mode}
            </h2>
            <strong className={'pstate ' + r.state}>{r.state}</strong>
          </div>
          <strong>
            {r.kind} · {nameOf(r.fund)} · {r.label}
          </strong>
          <small>
            {new Date(r.created).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST · #
            {r.id.slice(0, 8)}
          </small>
          {admin && (
            <>
              <p>
                {r.party} · {r.phone} · {r.payer || 'Guest'}
              </p>
              {r.proof && (
                <a className="link" target="_blank" rel="noreferrer" href={'/api/proof/' + r.id}>
                  View payment proof ↗
                </a>
              )}
              {r.receiver && <p>Paid to · {r.receiver}</p>}
              {r.ref && <strong>Reference · {r.ref}</strong>}
              {data.user.role === 'admin' && !data.user.delegated && (
                <div className="controls">
                  <button disabled={busy} className="btn primary" onClick={() => decide(r, 'confirm')}>
                    Confirm received & issue receipt
                  </button>
                  <button className="btn soft-red" disabled={busy} onClick={() => decide(r, 'reject')}>
                    Reject
                  </button>
                </div>
              )}
            </>
          )}
          {r.reason && <p>Reason · {r.reason}</p>}
          {r.receipt && (
            <a href={'/api/copy/' + r.receipt + '/pdf'} className="link">
              Download receipt · {r.receipt} ↓
            </a>
          )}
        </article>
      ))}
      {entry && <Receipt entry={entry} user={data.user} close={() => show(null)} changed={reload} />}
    </main>
  )
}
