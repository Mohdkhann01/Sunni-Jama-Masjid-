import { useState } from 'react'
import { api } from '@/api/client.js'
import { useData } from '@/hooks/useData.js'
import { money } from '@/utils/display.js'
import { Notice } from '@/components/Controls.jsx'

const fields = (f) => Object.fromEntries(new FormData(f))
const options = (xs) => xs.map((x) => <option key={x}>{x}</option>)
function Receipt({ id }) {
  return id ? (
    <a className="btn outline" href={'/api/copy/' + encodeURIComponent(id) + '/pdf'}>
      Receipt PDF · {id}
    </a>
  ) : null
}
function useActions(path) {
  const [rev, set] = useState(0),
    [notice, say] = useState(''),
    [failed, fail] = useState(false),
    [busy, wait] = useState(false)
  const { data: d, error } = useData(path, rev)
  async function run(body, done) {
    if (busy) return
    wait(true)
    fail(false)
    say('')
    try {
      const result = await api(path, body)
      say(body.action === 'cash' ? 'Cash recorded. Receipt ready.' : 'Saved.')
      done?.(result)
      set((n) => n + 1)
    } catch (e) {
      fail(true)
      say(e.message)
    } finally {
      wait(false)
    }
  }
  return {
    d,
    run,
    say,
    notice: (
      <Notice error={failed || !!error} positive={notice === 'Saved.'}>
        {error || notice || (!d ? 'Loading…' : '')}
      </Notice>
    ),
    busy,
  }
}
export function Welfare() {
  const { d, run, notice, busy } = useActions('aid')
  const [family, pick] = useState('')
  if (!d) return notice
  return (
    <section className="stack outreach">
      <div>
        <div className="kicker">Private register</div>
        <h2>Zakat & welfare</h2>
        <p>
          Applications are visible to the filing account and welfare officers. Only the pool and payment
          amount go into accounts.
        </p>
      </div>
      {notice}
      {d.staff && (
        <>
          <div className="vcards">
            {d.accounts.map((a) => (
              <article className="panel" key={a.fund + a.pool}>
                <small>
                  {a.fund} · {a.pool}
                </small>
                <h3>{money(a.available)} available</h3>In {money(a.income)} · Out {money(a.spent)} · Refunds{' '}
                {money(a.refunded)}
              </article>
            ))}
          </div>
          <p>
            Record gifts with purpose Zakat, Sadaqah or Khairat in Donate or Manual entry. Verify eligibility
            before approving. Approval alone does not reserve funds.
          </p>
        </>
      )}
      <details className="panel">
        <summary>+ New assistance request</summary>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            const f = e.currentTarget
            run({ ...fields(f), action: 'apply' }, () => {
              f.reset()
              pick('')
            })
          }}
        >
          {d.staff && (
            <>
              <a href="/tools.html?tab=beneficiaries">Manage confidential families →</a>
              <label>
                Eligible family
                <select name="family" value={family} onChange={(e) => pick(e.target.value)}>
                  <option value="">New applicant</option>
                  {d.registry.map((x) => (
                    <option key={x._id} value={x._id}>
                      {x.familyCode} · {x.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {!family && (
            <>
              <label>
                Beneficiary name
                <input required name="name" maxLength="75" />
              </label>
              <label>
                Private contact
                <input required name="contact" maxLength="80" />
              </label>
            </>
          )}
          <label>
            Assistance<select name="cause">{options(d.causes)}</select>
          </label>
          <label>
            Account<select name="fund">{options(['masjid', 'madrasa'])}</select>
          </label>
          <label>
            Pool<select name="pool">{options(d.pools)}</select>
          </label>
          <label>
            Amount ₹<input name="amount" type="number" min=".01" step=".01" required />
          </label>
          <label>
            Reason
            <input name="details" required maxLength="500" />
          </label>
          <button className="btn primary" disabled={busy}>
            Submit for review
          </button>
        </form>
      </details>
      <h3>Requests & distribution history</h3>
      {!d.cases.length && <p>No requests yet.</p>}
      {d.cases.map((c) => (
        <article key={c._id} className="panel stack-sm">
          <small>
            {c.fund} · {c.pool} · {new Date(c.created).toLocaleDateString('en-IN')}
          </small>
          <h3>
            {c.name} {c.familyCode} · {money(c.paise)}
          </h3>
          <strong>
            {c.cause} · {c.state}
          </strong>
          <span>
            {c.contact} · {c.details}
          </span>
          {c.decision && (
            <span>
              {c.decision} · Reviewed by {c.reviewer}
            </span>
          )}
          {c.paid && <span>Paid {c.paid} IST</span>}
          <Receipt id={c.receipt} />
          {d.staff && c.state === 'Pending' && (
            <form
              className="stack-sm"
              onSubmit={(e) => {
                e.preventDefault()
                run({ id: c._id, ...fields(e.currentTarget), action: e.nativeEvent.submitter.value })
              }}
            >
              <input
                required
                name="decision"
                placeholder="Decision reason visible to applicant"
                maxLength="250"
              />
              <div className="controls">
                <button className="btn primary" value="approve" disabled={busy}>
                  Approve
                </button>
                <button className="btn outline" value="reject" disabled={busy}>
                  Reject
                </button>
              </div>
            </form>
          )}
          {d.canPay && c.state === 'Approved' && (
            <form
              className="stack-sm"
              onSubmit={(e) => {
                e.preventDefault()
                if (
                  confirm('Already paid ' + money(c.paise) + ' outside the website? This records an expense.')
                )
                  run({ action: 'pay', id: c._id, ...fields(e.currentTarget) })
              }}
            >
              <select name="mode">{options(['Cash', 'UPI', 'QR code', 'Bank transfer', 'Cheque'])}</select>
              <input name="ref" placeholder="Reference required except cash" />
              <button className="btn primary" disabled={busy}>
                Record completed distribution
              </button>
            </form>
          )}
        </article>
      ))}
    </section>
  )
}
export function Assistant({ user }) {
  const staff = user.role === 'admin' || user.rights?.includes('reports')
  const [q, change] = useState(''),
    [history, add] = useState([]),
    [busy, wait] = useState(false)
  async function ask(question) {
    wait(true)
    change('')
    try {
      const r = await api('ask', { question })
      add((h) => [{ question, ...r }, ...h].slice(0, 12))
    } catch (e) {
      add((h) => [{ question, answer: e.message }, ...h])
    } finally {
      wait(false)
    }
  }
  return (
    <section className="stack outreach">
      <div>
        <div className="kicker">Local assistant · Read only</div>
        <h2>Ask about accounts</h2>
        <p>
          Ask in Hindi, Hinglish or English. Answers use posted records. Check the date range shown. Default
          is this month.
        </p>
      </div>
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault()
          ask(q)
        }}
      >
        <input
          required
          value={q}
          maxLength="240"
          onChange={(e) => change(e.target.value)}
          placeholder="Mera kitna baki hai?"
        />
        <button className="btn primary" disabled={busy}>
          Ask
        </button>
      </form>
      <div className="flowlinks">
        {[
          'My receipts',
          'Pending dues',
          ...(staff
            ? [
                'Is mahine kitna chanda aaya?',
                'Last 6 months electricity',
                'Top rental income',
                'Annual report',
                'Masjid expenses',
              ]
            : []),
        ].map((x) => (
          <button disabled={busy} className="btn outline" key={x} onClick={() => ask(x)}>
            {x}
          </button>
        ))}
      </div>
      {history.map((r, i) => (
        <article className="panel stack-sm" key={i}>
          <small>{r.question}</small>
          <strong>{r.answer}</strong>
          {r.link && <a href={r.link}>Download PDF ↓</a>}
        </article>
      ))}
    </section>
  )
}
async function readQr(file) {
  const { default: decode } = await import('jsqr')
  const bitmap = await createImageBitmap(file)
  const c = document.createElement('canvas'),
    scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  c.width = bitmap.width * scale
  c.height = bitmap.height * scale
  const g = c.getContext('2d')
  g.drawImage(bitmap, 0, 0, c.width, c.height)
  bitmap.close()
  return decode(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data
}
export function Field({ user }) {
  const { d, run, notice, say, busy } = useActions('field')
  const [owner, select] = useState(''),
    [image, show] = useState(null),
    [receipt, setReceipt] = useState(''),
    [state, filter] = useState('Pending')
  const key = 'sjm.drafts.' + user.name
  const [drafts, save] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || '{}')
    } catch {
      return {}
    }
  })
  function persist(next) {
    localStorage.setItem(key, JSON.stringify(next))
    save(next)
  }
  function remove(id) {
    const next = { ...drafts }
    delete next[id]
    persist(next)
  }
  if (!d) return notice
  const selected = d.houses.find((x) => x.owner === owner)
  const visible = d.bills.filter((b) => b.owner === owner && b.outstanding > 0 === (state === 'Pending'))
  const total = (rows) => money(rows.reduce((s, x) => s + x.paise, 0))
  async function scan(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      const value = await readQr(file)
      const h = d.houses.find((x) => x.qr && value === 'SJM:' + x.qr)
      if (!h) throw Error()
      select(h.owner)
      filter('Pending')
      say('House matched. Check the name before collecting.')
    } catch {
      say('QR unreadable or house not assigned. Select the house manually.')
    }
  }
  return (
    <section className="stack outreach">
      <div>
        <div className="kicker">Field register · {d.today} IST</div>
        <h2>Digital collection</h2>
      </div>
      <div className="vcards">
        {[
          ['Today', d.cash.filter((c) => c.when.startsWith(d.today))],
          ...['Held', 'Submitted', 'Received'].map((s) => [s, d.cash.filter((c) => c.custody === s)]),
        ].map(([name, list]) => (
          <article key={name} className="panel">
            <small>{name}</small>
            <h3>{total(list)}</h3>
          </article>
        ))}
      </div>
      {notice}
      <Receipt id={receipt} />
      {d.admin && (
        <details className="panel">
          <summary>Assign households & print QR</summary>
          {d.houses.map((h) => (
            <form
              key={h.owner}
              className="stack-sm"
              onSubmit={(e) => {
                e.preventDefault()
                run({ action: 'assign', owner: h.owner, ...fields(e.currentTarget) })
              }}
            >
              <strong>
                {h.label} · {h.owner}
              </strong>
              <select name="collector" defaultValue={h.collector || ''}>
                <option value="">Unassigned</option>
                {d.collectors.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.fullName || c._id} · {c._id}
                  </option>
                ))}
              </select>
              <div className="controls">
                <button disabled={busy} className="btn primary">
                  Save assignment
                </button>
                {h.qr && (
                  <button
                    type="button"
                    className="btn outline"
                    onClick={() =>
                      run({ action: 'qr', owner: h.owner }, (r) => show({ ...r, label: h.label }))
                    }
                  >
                    QR code
                  </button>
                )}
              </div>
            </form>
          ))}
          {image && (
            <div>
              <img src={image.image} width="240" alt={image.label} />
              <a href={image.image} download={image.label + '.png'}>
                Download {image.label} QR
              </a>
            </div>
          )}
        </details>
      )}
      {d.collect && (
        <>
          <label>
            Assigned household
            <select value={owner} onChange={(e) => select(e.target.value)}>
              <option value="">Choose house</option>
              {d.houses.map((h) => (
                <option key={h.owner} value={h.owner}>
                  {h.label} · {h.owner}
                </option>
              ))}
            </select>
          </label>
          <label>
            Scan house QR
            <input type="file" accept="image/*" capture="environment" onChange={scan} />
          </label>
          <div className="controls">
            {['Pending', 'Completed'].map((x) => (
              <button
                className={'btn ' + (state === x ? 'primary' : 'outline')}
                key={x}
                onClick={() => filter(x)}
              >
                {x}
              </button>
            ))}
          </div>
          <p>
            {d.admin
              ? 'Keep this page open to save a draft. Reconnect and verify cash before posting.'
              : 'Only an administrator can record payments. Use Pay for your own Razorpay payments.'}
          </p>
          {Object.entries(drafts).map(([id, r]) => (
            <div key={id} className="controls">
              Draft · {id} · ₹{r.amount}
              <button className="btn outline" onClick={() => remove(id)}>
                Discard
              </button>
            </div>
          ))}
          {selected && !visible.length && <Notice>No {state.toLowerCase()} bills for this household.</Notice>}
          {selected &&
            visible.map((b) => (
              <article className="panel stack-sm" key={b.id + ':' + b.outstanding}>
                <strong>
                  {b.month} · {b.fund} · {money(b.outstanding)} due
                </strong>
                {b.awaiting && <Notice>Awaiting payment confirmation. Do not collect again.</Notice>}
                {b.outstanding > 0 && !b.awaiting && d.admin && (
                  <form
                    className="stack-sm"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const f = fields(e.currentTarget)
                      if (!f.amount || +f.amount <= 0 || +f.amount > b.outstanding / 100)
                        return say('Check amount.')
                      const draft = {
                        amount: f.amount,
                        requestId: drafts[b.id]?.requestId || crypto.randomUUID(),
                      }
                      try {
                        persist({ ...drafts, [b.id]: draft })
                      } catch {
                        return say('Device storage unavailable.')
                      }
                      if (e.nativeEvent.submitter?.value === 'draft' || !navigator.onLine)
                        return say('Draft saved locally. No payment posted.')
                      if (confirm('Cash received from ' + f.party + ' for ₹' + f.amount + '?'))
                        run({ ...f, ...draft, id: b.id, action: 'cash' }, (r) => {
                          setReceipt(r.receipt)
                          remove(b.id)
                        })
                    }}
                  >
                    <input name="party" placeholder="Paid by" required maxLength="75" />
                    <input name="phone" placeholder="Mobile (optional)" inputMode="tel" />
                    <input
                      type="number"
                      name="amount"
                      required
                      min=".01"
                      step=".01"
                      max={b.outstanding / 100}
                      defaultValue={drafts[b.id]?.amount || b.outstanding / 100}
                    />
                    <button disabled={busy} className="btn outline" value="draft" formNoValidate>
                      Save draft
                    </button>
                    <button disabled={busy} className="btn primary" value="collect">
                      Confirm cash & issue receipt
                    </button>
                  </form>
                )}
              </article>
            ))}
        </>
      )}
      {d.manager && (
        <details className="panel">
          <summary>Daily cash by collector</summary>
          {[...new Set(d.cash.map((c) => c.when.slice(0, 10) + ' · ' + c.by))].map((k) => (
            <p key={k}>
              {k} · {total(d.cash.filter((c) => c.when.slice(0, 10) + ' · ' + c.by === k))}
            </p>
          ))}
        </details>
      )}
      <h3>Cash handover</h3>
      {!d.cash.length && <p>No collections yet.</p>}
      {d.cash.map((c) => (
        <article key={c.id} className="panel stack-sm">
          <strong>
            {c.by} · {money(c.paise)} · {c.custody}
          </strong>
          <small>
            {c.when} · {c.fund} {c.receivedBy && ' · Received by ' + c.receivedBy + ' ' + c.receivedAt}
          </small>
          <Receipt id={c.id} />
          {(c.by === user.name && c.custody === 'Held'
            ? ['submit']
            : d.manager && c.by !== user.name && c.custody === 'Submitted'
              ? ['accept', 'return']
              : []
          ).map((action) => (
            <button
              key={action}
              disabled={busy}
              className="btn outline"
              onClick={() => {
                if (confirm(action + ' ' + money(c.paise) + ' cash?')) run({ action, id: c.id })
              }}
            >
              {
                {
                  submit: 'Submit handover',
                  accept: 'Confirm cash received',
                  return: 'Return for correction',
                }[action]
              }
            </button>
          ))}
        </article>
      ))}
    </section>
  )
}
