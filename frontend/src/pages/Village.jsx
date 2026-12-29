import { useState, useRef, useEffect } from 'react'
import { api } from '@/api/client.js'
import { useData } from '@/hooks/useData.js'
import { money, today, nameOf, t } from '@/utils/display.js'
import { openChat } from '@/utils/dua.js'
import { Photo } from '@/components/Photo.jsx'
import { columns, importHomes } from '@/utils/houses.js'
import './village.css'
import {
  LayoutDashboard,
  House,
  Users,
  CalendarDays,
  BriefcaseBusiness,
  Wallet,
  Files,
  SlidersHorizontal,
  ArrowRight,
} from 'lucide-react'
const icons = {
  overview: LayoutDashboard,
  house: House,
  committee: Users,
  meeting: CalendarDays,
  staff: BriefcaseBusiness,
  expense: Wallet,
  document: Files,
  admin: SlidersHorizontal,
}
const fields = {
  house: 'number head father? mobile? ward? address? members:number masjidRate:money? madrasaRate:money?',
  committee: 'name designation login? mobile? start:date end:date photo:image?',
  meeting: 'name date:date time:time agenda:long minutes:long? decisions:long?',
  staff: 'name position mobile? salary:money start:date',
  expense: 'name purpose amount:money date:date photo:image?',
  salary: 'staff month:month amount:money date:date photo:image?',
  document: 'name date:date notes:long? photo:image',
  policy: 'monthly:money? limit:money?',
  transfer: 'to code',
  collector: 'to',
  close: 'year:number',
}
const labels = {
  number: 'House number',
  head: 'Head of household',
  father: 'Father’s name',
  members: 'Family size',
  masjidRate: 'Masjid ₹ / month',
  madrasaRate: 'Madrasa ₹ / month',
  login: 'Linked login',
  monthly: 'Default monthly dues ₹',
  limit: 'Independent approval from ₹',
  salary: 'Monthly salary ₹',
  amount: 'Amount ₹',
  to: 'Member account',
  code: 'Current authenticator code',
  year: 'Financial year starting in April',
  position: 'Position (Imam, Muazzin, teacher, caretaker…)',
  purpose: 'Expense category',
  decisions: 'Resolutions',
}
const names = {
  house: 'Household',
  committee: 'Committee member',
  meeting: 'Meeting',
  staff: 'Staff member',
  expense: 'Expense request',
  salary: 'Salary / advance',
  document: 'Private document',
  policy: 'Monthly dues & approval limit',
  collector: 'Collector receipt permission',
  close: 'Close financial year',
  transfer: 'Transfer super admin',
}
const urdu = document.documentElement.lang === 'ur'
const tr = (en, hi, ur) => (urdu ? ur : t(en, hi))
const tabs = {
  overview: tr('Overview', 'सारांश', 'خلاصہ'),
  house: tr('Houses', 'घर', 'گھر'),
  committee: tr('Committee', 'समिति', 'کمیٹی'),
  meeting: tr('Meetings', 'बैठकें', 'اجلاس'),
  staff: tr('Payroll', 'वेतन', 'تنخواہ'),
  expense: tr('Expenses', 'खर्च', 'اخراجات'),
  document: tr('Documents', 'दस्तावेज़', 'دستاویزات'),
  admin: tr('Controls', 'प्रबंधन', 'انتظام'),
}
const password = ['transfer', 'policy', 'close', 'committee', 'link', 'pay', 'approve', 'reject', 'collector']
const Accounts = ({ list = [] }) =>
  list.map((a) => (
    <option key={a._id} value={a._id}>
      {a.fullName} · {a._id}
    </option>
  ))
function Editor({ kind, d, row = {}, run, cancel }) {
  const pick = {
    designation: d.roles,
    login: d.accounts?.map((a) => a._id) || [],
    to:
      d.accounts?.filter((a) => kind !== 'collector' || a.rights?.includes('collect')).map((a) => a._id) ||
      [],
    staff: d.rows.filter((r) => r.kind === 'staff' && r.active).map((r) => r._id),
  }
  return (
    <form
      className="panel stack"
      onSubmit={async (e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget),
          body = Object.fromEntries(form)
        if (row._id && kind !== 'house') body.id = row._id
        if (kind === 'house' && row.owner) body.owner = row.owner
        if (kind === 'committee') {
          body.publish = form.has('publish')
          body.rights = form.getAll('rights')
        }
        if (['committee', 'staff', 'house'].includes(kind)) body.active = form.has('active')
        if (kind === 'collector') body.enable = form.has('enable')
        if (kind === 'salary') {
          body.advance = form.has('advance')
          body.name = 'Salary'
          body.purpose = 'Salary'
        }
        if (
          kind === 'transfer' &&
          !confirm('Transfer ALL admin access to ' + body.to + '? Your account will become a regular member.')
        )
          return
        if (
          kind === 'close' &&
          !confirm(
            'Lock ledger entries through March ' +
              (+body.year + 1) +
              ' for this fund? This cannot be undone in the dashboard.'
          )
        )
          return
        await run(kind === 'salary' ? 'expense' : kind, body)
      }}
    >
      <h3>{names[kind]}</h3>
      {kind === 'transfer' && (
        <p>
          Both accounts need 2FA. Verify the member and login first. Both sessions will end. Your committee
          seats will be deactivated.
        </p>
      )}
      {kind === 'policy' && (
        <p>
          Leave the limit blank for no threshold. At or above the limit, a second approver is required. Blank
          household rates use the default.
        </p>
      )}
      {kind === 'collector' && (
        <p>
          Assign Collect permission in Login &amp; security first. Cash receipts are limited to assigned
          houses. Saving signs the collector out.
        </p>
      )}
      <div className="v7grid">
        {fields[kind].split(' ').map((raw) => {
          const [k, type] = raw.replace('?', '').split(':'),
            required = !raw.endsWith('?')
          const value =
            row[k] ?? (type === 'date' ? d.today : type === 'month' ? d.period : k === 'members' ? 1 : '')
          const props = {
            required,
            name: k,
            defaultValue: type === 'money' ? (value ? value / 100 : '') : value,
          }
          return (
            <label key={k}>
              {k === 'photo'
                ? kind === 'committee'
                  ? 'Photo'
                  : kind === 'document'
                    ? 'Scan (image)'
                    : 'Bill image'
                : labels[k] || k[0].toUpperCase() + k.slice(1)}
              {required ? ' *' : ''}
              {pick[k] ? (
                <select {...props}>
                  <option value="">Choose</option>
                  {pick[k].map((v) => (
                    <option key={v} value={v}>
                      {k === 'staff'
                        ? d.rows.find((x) => x._id === v).name
                        : ['login', 'to'].includes(k)
                          ? [d.accounts.find((a) => a._id === v)?.fullName, v].filter(Boolean).join(' · ')
                          : v}
                    </option>
                  ))}
                </select>
              ) : type === 'long' ? (
                <textarea {...props} maxLength={1600} />
              ) : type === 'image' ? (
                <Photo name={k} initial={value} required={required} />
              ) : (
                <input
                  {...props}
                  type={type === 'money' ? 'number' : type || 'text'}
                  min={['number', 'money'].includes(type) ? 1 : undefined}
                  step={type === 'money' ? '.01' : undefined}
                />
              )}
            </label>
          )
        })}
      </div>
      {kind === 'committee' && (
        <>
          <strong>Permissions for {nameOf(d.fund)} only</strong>
          <small>
            Fund admin has all fund permissions. Only the super admin assigns access and posts payouts.
          </small>
          <div className="flowlinks">
            {d.rights.map((k) => (
              <label className="check-row" key={k}>
                <input type="checkbox" name="rights" value={k} defaultChecked={row.rights?.includes(k)} />
                {k}
              </label>
            ))}
          </div>
        </>
      )}
      {['house', 'committee', 'staff'].includes(kind) && (
        <label className="check-row">
          <input type="checkbox" name="active" defaultChecked={row.active !== false} /> Active
        </label>
      )}
      {kind === 'committee' && (
        <label className="check-row">
          <input type="checkbox" name="publish" defaultChecked={row.publish} /> Publish name, role, term and
          photo on About
        </label>
      )}
      {kind === 'collector' && (
        <label className="check-row">
          <input type="checkbox" name="enable" /> Allow cash receipts (unchecked revokes)
        </label>
      )}
      {kind === 'salary' && (
        <label className="check-row">
          <input type="checkbox" name="advance" /> Salary advance
        </label>
      )}
      <div className="flowlinks">
        <button className="btn primary">{kind === 'transfer' ? 'Transfer access' : 'Save'}</button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
function printRecord(el, title) {
  const w = window.open('', '_blank')
  if (!w) return window.alert('Allow popups to print.')
  w.opener = null
  w.document.title = title
  const css = w.document.createElement('style')
  css.textContent =
    'body{font:15px/1.6 Arial;color:#063d32;margin:32px} img{width:96px;border-radius:12px} article{border:1px solid #ccc;padding:20px;margin:10px 0;break-inside:avoid}button,form,a,input,select,details{display:none}strong,span{margin-right:12px}h2{border-bottom:2px solid #167650} table{border-collapse:collapse;width:100%}td,th{padding:6px;border:1px solid #ddd;text-align:left}'
  w.document.head.append(css)
  const head = w.document.createElement('h2')
  head.textContent = title
  w.document.body.append(head, el.cloneNode(true))
  Promise.all([...w.document.images].map((im) => im.decode().catch(() => {}))).then(() => w.print())
}
function Summary({ d }) {
  const trend = d.trend || [],
    recent = trend.filter((r) => r._id <= d.period).slice(-6),
    max = Math.max(1, ...recent.flatMap((r) => [r.income, r.expense]))
  return (
    <div className="stack">
      {d.trend && (
        <>
          <div className="v7metrics">
            {Object.entries({
              'Active homes': d.count,
              'Recorded residents': d.people,
              Expected: money(d.expected),
              'Collected on bills': money(d.expected - d.remaining),
              'Month due': money(d.remaining),
              'Prior arrears': money(d.arrears),
              'Ledger net · all months': money(trend.reduce((n, r) => n + r.income - r.expense, 0)),
              'Pending requests': d.rows.filter((r) => r.state === 'Pending').length,
            }).map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <section className="panel stack">
            <h3>Income &amp; expenses · latest active months</h3>
            {!recent.length && 'No ledger activity.'}
            {recent.map((r) => (
              <div key={r._id}>
                <strong>{r._id}</strong> · + {money(r.income)} / − {money(r.expense)}
                <div className="v7bar" style={{ width: (r.income / max) * 100 + '%' }} />
                <div className="v7bar out" style={{ width: (r.expense / max) * 100 + '%' }} />
              </div>
            ))}
          </section>
          <section className="panel stack">
            <h3>Collector handover</h3>
            {!d.collectors.length && 'No cash collected this month.'}
            {d.collectors.map((x) => (
              <p key={x._id}>
                {x._id} · {money(x.total)} collected · {money(x.received)} received
              </p>
            ))}
            <details>
              <summary>Correction history · last 100 voids</summary>
              {d.corrections.map((x) => (
                <p key={x.id}>
                  {x.id} · {money(x.paise)} · {x.voidReason} · {x.voidBy}
                </p>
              ))}
            </details>
          </section>
        </>
      )}
      <div className="panel stack">
        <h3>Quick links</h3>
        <a href="/pay.html">Dues, advance payments &amp; receipts →</a>
        <a href="/about.html#committee">Public committee →</a>
        <a href="/tools.html?tab=security">Login &amp; security →</a>
        {d.root && <a href="/tools.html?tab=field">Assign collectors &amp; confirm handover →</a>}
      </div>
    </div>
  )
}
function setFilter(key, value) {
  const url = new URL(location.href)
  if (value) url.searchParams.set(key, value)
  else url.searchParams.delete(key)
  history.replaceState(history.state, '', url)
}
function Homes({ d, run, edit, say, title }) {
  const [q, search] = useState(''),
    [owner, select] = useState('')
  const [onlyDue, limit] = useState(new URLSearchParams(location.search).get('only') === 'due')
  const sheet = useRef(null)
  const grouped = new Map()
  for (const bill of d.bills) {
    if (!grouped.has(bill.owner)) grouped.set(bill.owner, [])
    grouped.get(bill.owner).push(bill)
  }
  const list = d.homes.filter((h) =>
    [h.label, h.number, h.mobile, h.ward, h.father, h.linked]
      .join(' ')
      .toLowerCase()
      .includes(q.toLowerCase())
  )
  const summary = list
    .map((h) => {
      const all = grouped.get(h.owner) || [],
        current = all.find((b) => b.month === d.period)
      const previous = all.filter((b) => b.month < d.period).reduce((n, b) => n + b.outstanding, 0)
      return { h, current, previous, total: previous + (current?.outstanding || 0) }
    })
    .filter((item) => !onlyDue || item.total > 0)
  return (
    <>
      {d.root && !onlyDue && (
        <div className="panel stack">
          <div className="flowlinks">
            <button className="btn primary" onClick={() => edit('house')}>
              + Register home
            </button>
            <a href="/tools.html?tab=field">Collector assignments</a>
            <a href="/pay.html#bills">Collect payment</a>
          </div>
          <details>
            <summary>Import Excel or CSV</summary>
            <p>
              Use the first worksheet. Keep the template headers and enter mobile and house numbers as text.
              Rates are in rupees.
            </p>
            <a
              className="link"
              download="houses.csv"
              href={'data:text/csv;charset=utf-8,' + encodeURIComponent(columns.join(',') + '\r\n')}
            >
              Download blank template ↓
            </a>
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={async (e) => {
                const input = e.target
                try {
                  const rows = await importHomes(input.files[0])
                  if (confirm('Add ' + rows.length + ' households?')) await run('import', { rows })
                } catch (err) {
                  say(err.message)
                } finally {
                  input.value = ''
                }
              }}
            />
          </details>
          <label>
            Issue bills for {d.period} · choose a future month above to collect in advance
            <select value={owner} onChange={(e) => select(e.target.value)}>
              <option value="">All active houses</option>
              {d.homes
                .filter((h) => h.active)
                .map((h) => (
                  <option key={h.owner} value={h.owner}>
                    {h.label}
                  </option>
                ))}
            </select>
          </label>
          <small>
            Individual rates override {money(d.policy.monthly || 0)} default. Unpriced, exempt and existing
            bills are skipped.
          </small>
          <button
            className="btn outline"
            onClick={() =>
              confirm(
                'Issue ' +
                  nameOf(d.fund) +
                  ' bills for ' +
                  d.period +
                  ' · ' +
                  (owner ? d.homes.find((h) => h.owner === owner)?.label : 'ALL active houses') +
                  '?'
              ) && run('issue', { month: d.period, owner })
            }
          >
            Issue monthly dues
          </button>
        </div>
      )}
      <div className="flowlinks">
        <button
          aria-pressed={!onlyDue}
          onClick={() => {
            limit(false)
            setFilter('only', '')
          }}
        >
          All homes
        </button>
        <button
          aria-pressed={onlyDue}
          onClick={() => {
            limit(true)
            setFilter('only', 'due')
          }}
        >
          Outstanding only
        </button>
      </div>
      <input
        placeholder="Search house, ward, mobile or family"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      <a className="btn primary" href={'/api/village/pdf?fund=' + d.fund + '&period=' + d.period}>
        Download full month PDF
      </a>
      <button
        className="btn outline"
        onClick={() => printRecord(sheet.current, title + ' · Household collection')}
      >
        Print filtered collection / Save PDF
      </button>
      <div className="v7table panel" ref={sheet}>
        <table>
          <thead>
            <tr>
              {['House', 'Billed', 'Paid', 'Previous', 'Due'].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {summary.map(({ h, current, previous, total }) => (
              <tr key={h.owner}>
                <td>{h.label}</td>
                <td>{money(current?.amount || 0)}</td>
                <td>{money(current?.paid || 0)}</td>
                <td>{money(previous)}</td>
                <td>{money(total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Total</th>
              {['amount', 'paid', 'previous', 'total'].map((k) => (
                <th key={k}>{money(summary.reduce((sum, r) => sum + (r[k] ?? r.current?.[k] ?? 0), 0))}</th>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      {!summary.length && (
        <p role="status">{q || onlyDue ? 'No matching homes.' : 'No households registered yet.'}</p>
      )}
      {summary.map(({ h, total }) => (
        <article className="panel stack-sm" key={h.owner}>
          <strong>
            {h.label} · {h.active ? 'Active' : 'Inactive'}
          </strong>
          <p>
            {[
              h.number,
              h.ward,
              h.address,
              h.father && 'Father: ' + h.father,
              h.members && h.members + ' residents',
              h.mobile,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <small>
            Login · {h.linked || (h.owner.startsWith('~') ? 'Unlinked' : h.owner)} · Collector ·{' '}
            {h.collector || 'Unassigned'}
          </small>
          <div className="flowlinks">
            {d.root && total > 0 && (
              <button
                className="btn primary"
                onClick={() => {
                  try {
                    sessionStorage.setItem(
                      'collection',
                      JSON.stringify({ owner: h.owner, fund: d.fund, period: d.period, at: Date.now() })
                    )
                    location.assign('/pay.html#collection')
                  } catch {
                    say('Open Collect payment and select the household manually.')
                  }
                }}
              >
                Collect · {money(total)}
              </button>
            )}
            {d.root && <button onClick={() => edit('house', h)}>Edit home</button>}
            {h.mobile && total > 0 && (
              <button
                onClick={() =>
                  openChat(
                    h.mobile,
                    h.label +
                      ' · ' +
                      title +
                      ' · Balance due through ' +
                      d.period +
                      ': ' +
                      money(total) +
                      '. ' +
                      location.origin +
                      '/pay.html'
                  )
                }
              >
                WhatsApp reminder
              </button>
            )}
          </div>
          {d.root && h.owner.startsWith('~') && (
            <details>
              <summary>Link or unlink account</summary>
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  const login = new FormData(e.currentTarget).get('login')
                  if (confirm('Give ' + (login || 'no member') + ' access to all bills for ' + h.label + '?'))
                    run('link', { owner: h.owner, login })
                }}
              >
                <select name="login" defaultValue={h.linked || ''}>
                  <option value="">No linked account</option>
                  <Accounts list={d.accounts} />
                </select>
                <button className="btn outline">Save link</button>
              </form>
            </details>
          )}
        </article>
      ))}
    </>
  )
}
function Register({ d, tab, edit, run, user, title }) {
  const has = (k) => d.permissions.includes(k)
  const canEdit = {
    committee: d.root,
    staff: has('staff'),
    meeting: has('meetings'),
    document: has('documents'),
    expense: has('request'),
  }[tab]
  const [query, search] = useState('')
  const [stage, filter] = useState(() => {
    const v = new URLSearchParams(location.search).get('stage')
    return tab === 'expense' && ['Pending', 'Approved', 'Paid', 'Rejected'].includes(v) ? v : ''
  })
  const rows = d.rows.filter(
    (r) =>
      r.kind === tab &&
      (!stage || r.state === stage) &&
      [r.name, r.designation, r.position, r.purpose, r.date, r.login, r.agenda, r.state]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  )
  return (
    <>
      <div className="flowlinks">
        {canEdit && (
          <button className="btn primary" onClick={() => edit(tab)}>
            + {names[tab]}
          </button>
        )}
        {tab === 'staff' &&
          ['salary'].map((k) => (
            <button key={k} onClick={() => edit(k)}>
              {names[k]}
            </button>
          ))}
      </div>
      {tab === 'expense' && (
        <p>
          Independent approval from {d.policy.limit ? money(d.policy.limit) : 'no preset limit'}. Member
          requests always need another approver. Mark paid only after the actual payout.
        </p>
      )}
      <div className="work-search">
        <input
          type="search"
          aria-label="Search records"
          placeholder={'Search · ' + tabs[tab]}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        {tab === 'expense' && (
          <select
            aria-label="Expense status"
            value={stage}
            onChange={(e) => {
              filter(e.target.value)
              setFilter('stage', e.target.value)
            }}
          >
            <option value="">All statuses</option>
            {['Pending', 'Approved', 'Paid', 'Rejected'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        )}
      </div>
      {!rows.length && (
        <p role="status">{query || stage ? 'No matching records.' : 'No records for this fund yet.'}</p>
      )}
      {rows.map((r) => {
        const payroll = d.rows.filter((x) => x.staff === r._id && x.month === d.period && x.state === 'Paid'),
          paid = payroll.reduce((n, x) => n + x.amount, 0)
        return (
          <article className="panel stack-sm" key={r._id}>
            {r.photo && (
              <a href={r.photo} download={r.name + '.jpg'}>
                <img className="vphoto" alt={r.name} src={r.photo} />
              </a>
            )}
            <h3>
              {r.name} {r.active === false ? ' · Inactive' : ''}
            </h3>
            {tab === 'committee' && (
              <>
                <strong>
                  {r.designation} · {nameOf(d.fund)}
                </strong>
                <p>
                  {r.start} — {r.end}
                </p>
                <small>Member ID · {r._id.slice(0, 8).toUpperCase()}</small>
              </>
            )}
            {tab === 'meeting' && (
              <>
                <strong>
                  {r.date} · {r.time}
                </strong>
                <p>Agenda · {r.agenda}</p>
                <p>Minutes · {r.minutes}</p>
                <p>Resolutions · {r.decisions}</p>
              </>
            )}
            {tab === 'document' && (
              <p>
                {r.date} · {r.notes}
              </p>
            )}
            {tab === 'staff' && (
              <>
                <p>
                  {r.position} · Since {r.start} · {r.mobile}
                </p>
                <p>
                  Salary {money(r.salary)} · Paid {money(paid)} · Pending{' '}
                  {money(Math.max(0, r.salary - paid))}
                </p>
                {payroll.map((x) => (
                  <small key={x._id}>
                    {x.purpose} · {money(x.amount)} · {x.receipt}
                  </small>
                ))}
              </>
            )}
            {tab === 'expense' && (
              <>
                <strong>
                  {money(r.amount)} · {r.state}
                </strong>
                <p>
                  {r.purpose} · {r.date} · Requested by {r.by}
                </p>
                {r.reviewer && (
                  <p>
                    Reviewed by {r.reviewer} · {new Date(r.reviewed).toLocaleDateString()} {r.reason}
                  </p>
                )}
                {r.receipt && (
                  <p>
                    {r.paidAt} · {r.receipt}
                  </p>
                )}
                {r.state === 'Pending' && has('approve') && r.by !== user.name && (
                  <div className="flowlinks">
                    <button onClick={() => run('approve', { id: r._id })}>Approve</button>
                    <button
                      onClick={() => {
                        const reason = prompt('Reason for rejection')
                        if (reason) run('reject', { id: r._id, reason })
                      }}
                    >
                      Reject
                    </button>
                  </div>
                )}
                {r.state === 'Approved' && d.root && (
                  <form
                    className="stack"
                    onSubmit={(e) => {
                      e.preventDefault()
                      run('pay', { id: r._id, ...Object.fromEntries(new FormData(e.currentTarget)) })
                    }}
                  >
                    <select name="mode">
                      {['Cash', 'UPI', 'Bank transfer', 'Cheque', 'Other'].map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                    <input name="ref" placeholder="Bank reference for non-cash payment" />
                    <button className="btn primary">Confirm paid &amp; post expense</button>
                  </form>
                )}
              </>
            )}
            <div className="flowlinks">
              {canEdit && tab !== 'expense' && <button onClick={() => edit(tab, r)}>Edit</button>}
              {['committee', 'meeting'].includes(tab) && (
                <a className="btn outline" href={'/api/village/pdf?fund=' + d.fund + '&id=' + r._id}>
                  {tab === 'committee' ? 'ID card PDF' : 'Minutes PDF'}
                </a>
              )}
              {['committee', 'meeting'].includes(tab) && (
                <button
                  onClick={(e) =>
                    printRecord(
                      e.target.closest('article'),
                      title + ' · ' + (tab === 'committee' ? 'Membership card' : 'Minutes')
                    )
                  }
                >
                  Print / Save PDF
                </button>
              )}
            </div>
            {tab === 'committee' && r.rights && (
              <details>
                <summary>Access &amp; contact</summary>
                {[r.mobile, r.login, ...r.rights].filter(Boolean).join(' · ')}
              </details>
            )}
          </article>
        )
      })}
    </>
  )
}
export function Village({ data }) {
  const params = new URLSearchParams(location.search)
  const [fund, setFund] = useState(params.get('account') === 'madrasa' ? 'madrasa' : 'masjid')
  const [period, setPeriod] = useState(
    /^\d{4}-(0[1-9]|1[012])$/.test(params.get('period')) ? params.get('period') : today().slice(0, 7)
  )
  const [section, setSection] = useState(params.get('section') || 'overview')
  const dirty = useRef(false)
  const [busy, wait] = useState(false)
  const leave = () => {
    if (busy || (dirty.current && !confirm('Discard unsaved changes?'))) return false
    dirty.current = false
    return true
  }
  useEffect(() => {
    const guard = (e) => {
      if (dirty.current || busy) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [busy])
  useEffect(() => {
    const u = new URL(location.href)
    u.searchParams.set('account', fund)
    u.searchParams.set('period', period)
    u.searchParams.set('section', section)
    history.replaceState(history.state, '', u)
  }, [section, fund, period])
  return (
    <div className="stack v7">
      <section className="v7head">
        <h1>{tr('Village & committee', 'गाँव और समिति', 'گاؤں اور کمیٹی')}</h1>
        <div className="v7grid">
          <label>
            {tr('Fund', 'फंड', 'فنڈ')}
            <select value={fund} disabled={busy} onChange={(e) => leave() && setFund(e.target.value)}>
              {['masjid', 'madrasa'].map((k) => (
                <option value={k} key={k}>
                  {nameOf(k)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr('Month', 'महीना', 'مہینہ')}
            <input
              type="month"
              disabled={busy}
              value={period}
              onChange={(e) => {
                if (e.target.value && leave()) setPeriod(e.target.value)
              }}
            />
          </label>
        </div>
      </section>
      <Workspace
        key={fund + period}
        {...{ section, setSection, leave, dirty, busy, wait }}
        fund={fund}
        period={period}
        data={data}
      />
    </div>
  )
}
function Workspace({ fund, period, data, section, setSection, leave, dirty, busy, wait }) {
  const [rev, reload] = useState(0),
    [editor, open] = useState(null),
    [request, ask] = useState(null),
    [message, say] = useState(''),
    [failure, fail] = useState(false)
  const { data: d, error } = useData('village?fund=' + fund + '&month=' + encodeURIComponent(period), rev)
  const top = useRef(null)
  if (!d)
    return (
      <div
        className={failure || error ? 'notice error' : 'notice'}
        role={failure || error ? 'alert' : 'status'}
      >
        {error || 'Loading…'}{' '}
        {error && (
          <button className="btn outline" onClick={() => reload((v) => v + 1)}>
            Retry
          </button>
        )}
      </div>
    )
  const title = data.org[fund] + ' · ' + period
  const scroll = () => setTimeout(() => top.current?.scrollIntoView({ block: 'start' }), 50)
  const edit = (kind, row) => {
    open({ kind, row })
    say('')
    scroll()
  }
  const run = async (action, body) => {
    if (busy) return
    if (password.includes(action) && !body.current) {
      ask({ action, body })
      return
    }
    wait(true)
    say('')
    try {
      const result = await api('village', { ...body, fund, action })
      dirty.current = false
      fail(false)
      if (result.logout) {
        wait(false)
        setTimeout(() => location.assign('/login.html'), 50)
        return
      }
      ask(null)
      open(null)
      reload((v) => v + 1)
      say(
        result.receipt
          ? 'Posted · ' + result.receipt
          : result.count !== undefined
            ? result.count
              ? 'Created ' + result.count + ' records'
              : 'No new records. Check existing entries, eligibility and rates.'
            : 'Changes saved.'
      )
    } catch (e) {
      fail(true)
      say(e.message)
      ask(null)
    } finally {
      wait(false)
      scroll()
    }
  }
  const enabled = {
    overview: true,
    house: d.manage,
    committee: d.member,
    meeting: d.member,
    document: d.permissions.includes('documents'),
    expense: d.permissions.some((k) => ['request', 'approve', 'staff'].includes(k)),
    staff: d.permissions.includes('staff'),
    admin: d.root,
  }
  const tab = Object.hasOwn(tabs, section) && enabled[section] ? section : 'overview'
  const choose = (k) => {
    if (!leave()) return
    setSection(k)
    say('')
    open(null)
    scroll()
  }
  const pending = d.rows.filter((r) => r.kind === 'expense' && r.state === 'Pending').length
  return (
    <>
      <div className="flowlinks work-tabs" ref={top}>
        {Object.entries(tabs)
          .filter(([k]) => enabled[k])
          .map(([k, label]) => {
            const Icon = icons[k]
            return (
              <button disabled={busy} key={k} aria-pressed={tab === k} onClick={() => choose(k)}>
                <Icon size={17} aria-hidden="true" />
                {label}
              </button>
            )
          })}
      </div>
      {request && (
        <dialog
          className="v7confirm"
          ref={(el) => {
            if (el && !el.open) el.showModal()
          }}
          onCancel={() => ask(null)}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              run(request.action, { ...request.body, current: e.currentTarget.elements.current.value })
            }}
          >
            <h3>Confirm {request.action}</h3>
            <p>
              {title} ·{' '}
              {request.body.to ||
                request.body.login ||
                request.body.name ||
                request.body.year ||
                request.body.id ||
                ''}
            </p>
            <label>
              Current password
              <input name="current" type="password" autoComplete="current-password" required />
            </label>
            <button disabled={busy} className="btn primary">
              Confirm
            </button>
            <button type="button" disabled={busy} onClick={() => ask(null)}>
              Cancel
            </button>
          </form>
        </dialog>
      )}
      {(message || error) && (
        <div
          className={failure || error ? 'notice error' : 'notice positive'}
          role={failure || error ? 'alert' : 'status'}
        >
          {error || message}
        </div>
      )}
      <fieldset className="stack" disabled={busy}>
        {editor ? (
          <div
            onChangeCapture={() => {
              dirty.current = true
            }}
          >
            <Editor
              {...editor}
              d={d}
              run={run}
              cancel={() => {
                if (leave()) open(null)
              }}
            />
          </div>
        ) : tab === 'overview' ? (
          <>
            {(enabled.house || enabled.expense) && (
              <section className="work-actions">
                {enabled.house && (
                  <button onClick={() => choose('house')}>
                    <House />
                    <span>
                      {tr('House collection', 'घर का चंदा', 'گھر کا چندہ')}
                      <small>
                        {money(d.remaining + d.arrears)} · {tr('Due through', 'तक बकाया', 'تک بقایا')}{' '}
                        {period}
                      </small>
                    </span>
                    <ArrowRight />
                  </button>
                )}
                {enabled.expense && (
                  <button onClick={() => choose('expense')}>
                    <Wallet />
                    <span>
                      {tabs.expense}
                      <small>
                        {pending} · {tr('Pending review', 'समीक्षा बाकी', 'زیر جائزہ')}
                      </small>
                    </span>
                    <ArrowRight />
                  </button>
                )}
              </section>
            )}
            <Summary d={d} />
          </>
        ) : tab === 'house' ? (
          <Homes {...{ d, run, edit, say, title }} />
        ) : tab === 'admin' ? (
          <>
            <section className="panel stack">
              <h3>{nameOf(fund)} · Controls</h3>
              <p>
                Monthly rate {money(d.policy.monthly || 0)} · Approval limit{' '}
                {d.policy.limit ? money(d.policy.limit) : 'Off'}
              </p>
              <button className="btn outline" onClick={() => edit('policy', d.policy)}>
                Set default rate &amp; approval limit
              </button>
              <p>Ledger locked before {d.policy.closedBefore || '—'}</p>
              <button className="btn outline" onClick={() => edit('close')}>
                Close financial year
              </button>
              {d.policy.closures?.map((r) => (
                <small key={r.at}>
                  {r.until} · {r.by} · {new Date(r.at).toLocaleString()}
                </small>
              ))}
            </section>
            <section className="panel stack">
              <h3>Village-wide permissions</h3>
              <a href="/tools.html?tab=security">Roles, permissions &amp; authenticator →</a>
              {d.accounts
                .filter((a) => a.rights?.includes('collect'))
                .map((a) => (
                  <p key={a._id}>
                    {a._id} · Cash receipts {a.allowCash ? 'on' : 'off'}
                  </p>
                ))}
              <button className="btn outline" onClick={() => edit('collector')}>
                Collector receipt permission
              </button>
              <p>
                Daily backup · {d.backup ? 'Configured' : 'Set BACKUP_DIR on a persistent disk'} · Last
                verified {d.latest ? new Date(d.latest.verified).toLocaleString() : '—'}
              </p>
              <a href="/tools.html?tab=audit">Activity history →</a>
              <button disabled={!d.mfa} className="btn soft-red" onClick={() => edit('transfer')}>
                Transfer super admin
              </button>
              {!d.mfa && <p>Enable your authenticator first.</p>}
              {d.history.map((r) => (
                <small key={r._id}>
                  {r.by} → {r.to} · {new Date(r.updated).toLocaleString()}
                </small>
              ))}
            </section>
          </>
        ) : (
          <Register key={tab} {...{ d, tab, edit, run, title }} user={data.user} />
        )}
      </fieldset>
    </>
  )
}
