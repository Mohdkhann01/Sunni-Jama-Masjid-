import { useState, useEffect } from 'react'
import { useData } from '@/hooks/useData.js'
import { money, today, t } from '@/utils/display.js'
export function PublicExtras({ rows = [] }) {
  const campaigns = rows.filter((r) => r.kind === 'campaigns'),
    directory = rows.filter((r) => r.kind === 'committee')
  return (
    <>
      {campaigns.length > 0 && (
        <section className="vsection">
          <div className="kicker">Fundraising</div>
          <h2>Community projects</h2>
          <div className="vcards">
            {campaigns.map((c) => (
              <div key={c._id} className="panel stack-sm">
                {c.photo && <img loading="lazy" decoding="async" className="vcampaign" src={c.photo} alt={c.name} />}
                <strong>
                  {c.name} · {c.fund}
                </strong>
                <p>{c.description}</p>
                <progress value={c.raised / 100} max={c.target} />
                <p>
                  {money(c.raised)} of ₹{c.target} · Spent {money(c.spent)}
                </p>
                {c.end >= today() ? (
                  <a className="btn primary" href={'/donate.html?fund=' + c.fund + '&campaign=' + c._id}>
                    Donate
                  </a>
                ) : (
                  <small>Closed</small>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
      {directory.length > 0 && (
        <section className="vsection">
          <h2>Committee</h2>
          <div className="vcards">
            {directory.map((r) => (
              <div className="panel" key={r._id}>
                {r.photo && <img loading="lazy" decoding="async" className="vphoto" src={r.photo} alt="" />}
                <h3>{r.name}</h3>
                {r.designation} · {r.contact}
              </div>
            ))}
          </div>
        </section>
      )}
      {rows.find((r) => r.kind === 'brand')?.contact && (
        <p>Contact · {rows.find((r) => r.kind === 'brand').contact}</p>
      )}
    </>
  )
}
export function Slides({ rows }) {
  const slides = rows.filter((r) => r.kind === 'slides')
  const [i, show] = useState(0)
  useEffect(() => {
    if (slides.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = setInterval(() => show((x) => (x + 1) % slides.length), 7000)
    return () => clearInterval(id)
  }, [slides.length])
  const s = slides[i] || slides[0]
  return s ? (
    <section className="vslider">
      <img loading="lazy" decoding="async" src={s.photo} alt={s.name} />
      <div>
        <h2>{s.name}</h2>
        {s.caption}
        <div className="controls">
          {slides.map((x, n) => (
            <button aria-label={x.name} aria-pressed={i === n} key={x._id} onClick={() => show(n)}>
              {n + 1}
            </button>
          ))}
        </div>
      </div>
    </section>
  ) : null
}
export function Calendar() {
  const { data: rows = [] } = useData('showcase', 0)
  const [date, set] = useState(today()),
    [values, change] = useState({})
  const net = Math.max(0, +values.assets - (+values.debts || 0)) || 0
  return (
    <section className="stack">
      <div className="panel stack-sm">
        <h2>Hijri calendar</h2>
        <input type="date" value={date} onChange={(e) => set(e.target.value)} />
        {date && (
          <strong>
            {new Intl.DateTimeFormat('en-IN-u-ca-islamic', { dateStyle: 'full' }).format(
              new Date(date + 'T12:00')
            )}
          </strong>
        )}
        <small>Estimated date. Follow local moon sighting.</small>
        {rows
          .filter((r) => ['events', 'lessons', 'ramadan'].includes(r.kind) && r.date === date)
          .map((r) => (
            <div key={r._id}>
              <h3>{r.name || r.type || 'Ramadan'}</h3>
              {r.text || r.details || 'Sehri ' + r.sehri + ' · Iftar ' + r.iftar} {r.reference}
            </div>
          ))}
      </div>
      <div className="panel stack-sm">
        <h2>{t('Zakat & Fitra estimates', 'ज़कात और फ़ितरा')}</h2>
        <div className="vfields">
          {Object.entries({
            assets: 'Eligible assets ₹',
            debts: 'Eligible liabilities ₹',
            nisab: 'Local nisab ₹',
            rate: 'Zakat rate (%)',
            people: 'People',
            fitra: 'Local Fitra per person ₹',
          }).map(([k, n]) => (
            <label key={k}>
              {n}
              <input
                type="number"
                min={0}
                value={values[k] || ''}
                onChange={(e) => change({ ...values, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <strong>
          Zakat ·{' '}
          {values.nisab > 0 && values.rate > 0 && values.assets
            ? money(Math.round(net >= +values.nisab ? net * values.rate : 0))
            : '—'}{' '}
          · Fitra ·{' '}
          {values.people && values.fitra ? money(Math.round(values.people * values.fitra * 100)) : '—'}
        </strong>
        <small>
          Use a scholar-confirmed rate, threshold and holding period. The calculation stays on your device.
        </small>
      </div>
    </section>
  )
}
