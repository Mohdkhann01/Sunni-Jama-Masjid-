import { useState } from 'react'
import { useData } from '@/hooks/useData.js'
import { money, today } from '@/utils/display.js'
import { Notice } from '@/components/Controls.jsx'
export function Graph({ monthly }) {
  const months = Object.entries(monthly).sort().slice(-12)
  const peak = Math.max(1, ...months.flatMap(([, v]) => [v.income, v.expense]))
  return (
    <section className="panel stack-sm">
      <strong>Monthly income & expenses</strong>
      {months.length === 0 && <p>No entries yet.</p>}
      {months.map(([m, v]) => (
        <div className="graphrow" key={m}>
          <span>{m}</span>
          <div>
            {['income', 'expense'].map((k) => (
              <div key={k}>
                <small>
                  {k} · {money(v[k])}
                </small>
                <div
                  style={{
                    height: 7,
                    borderRadius: 4,
                    width: (100 * v[k]) / peak + '%',
                    background: k === 'income' ? '#167351' : '#c34549',
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}
export function Books({ compact = false }) {
  const year = Number(today().slice(0, 4)) - (today().slice(5, 7) < '04' ? 1 : 0)
  const [fy, set] = useState(year),
    [fund, choose] = useState('all'),
    [book, pick] = useState('All'),
    [q, find] = useState(''),
    [to, end] = useState(today())
  const query = new URLSearchParams({ fund, from: fy + '-04-01', to })
  const { data: d, error } = useData('books?' + query, 0)
  if (compact)
    return !d ? null : (
      <>
        <div className="vfields panel">
          {[
            ['Today · received', money(d.todayIncome)],
            ['Today · paid', money(d.todayExpense)],
            ['Cash', money(d.closing.Cash)],
            ['Bank', money(d.closing.Bank)],
            ['Houses', d.homes],
            ['Approvals', d.pending],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <Graph monthly={d.monthly} />
      </>
    )
  return (
    <>
      <h2>Account books</h2>
      <div className="vfields">
        <label>
          Financial year
          <select
            value={fy}
            onChange={(e) => {
              set(+e.target.value)
              end(+e.target.value + 1 + '-03-31')
            }}
          >
            {Array.from({ length: 20 }, (_, i) => (
              <option key={i} value={year - i}>
                {year - i} – {year + 1 - i}
              </option>
            ))}
          </select>
        </label>
        <label>
          As of
          <input
            type="date"
            value={to}
            min={fy + '-04-01'}
            max={fy + 1 + '-03-31'}
            onChange={(e) => end(e.target.value)}
          />
        </label>
        <label>
          Fund
          <select value={fund} onChange={(e) => choose(e.target.value)}>
            {['all', 'masjid', 'madrasa'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <Notice error>{error}</Notice>
      {d && (
        <>
          <div className="flowlinks">
            <a href={'/api/books?xlsx=1&' + query}>Download Excel ↓</a>
            <button onClick={() => window.print()}>Print / PDF</button>
          </div>
          <section className="panel stack-sm">
            {['Cash', 'Bank'].map((k) => (
              <div key={k}>
                <strong>{k}</strong> · Opening {money(d.opening[k])} · Closing {money(d.closing[k])}
              </div>
            ))}
            <small>
              Cash mode enters the cash book. All other settled payments enter the bank book. Transfers are
              excluded from income and expenses.
            </small>
            <p>
              Income {money(d.income)} · Expenses {money(d.expense)}
            </p>
            {d.budgets.map((b) => (
              <p key={b._id}>
                {b.month} · {b.fund} · Budget ₹{b.amount} · Spent {money(b.spent)}
              </p>
            ))}
            {d.statements.map((b) => (
              <p key={b._id}>
                Statement {b.reference} · difference {money(b.difference)}
              </p>
            ))}
          </section>
          <Graph monthly={d.monthly} />
          <section className="panel">
            <h3>Net by purpose</h3>
            {Object.entries(d.purpose).map(([k, v]) => (
              <div key={k} className="line">
                <span>{k}</span>
                <strong>{money(v)}</strong>
              </div>
            ))}
          </section>
          <div className="flowlinks">
            {['All', 'Cash', 'Bank'].map((k) => (
              <button key={k} aria-pressed={book === k} onClick={() => pick(k)}>
                {k}
              </button>
            ))}
          </div>
          <input
            type="search"
            placeholder="Filter by category or ID"
            value={q}
            onChange={(e) => find(e.target.value)}
          />
          {d.lines
            .filter(
              (l) =>
                (book === 'All' || book === l.account) &&
                (l.description + l.id).toLowerCase().includes(q.toLowerCase())
            )
            .reverse()
            .map((l, i) => (
              <div key={i} className="panel line">
                <div>
                  {l.date} · {l.account} · {l.fund}
                  <br />
                  {l.description}
                  <br />
                  <small>{l.id}</small>
                </div>
                <strong>{money(l.delta)}</strong>
              </div>
            ))}
        </>
      )}
    </>
  )
}
