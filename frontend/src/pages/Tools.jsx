import { Village } from './Village.jsx'
import { openChat } from '@/utils/dua.js'
import { Search, ArrowUpRight } from 'lucide-react'
import { Field as Collections, Welfare, Assistant } from './Outreach.jsx'
import { useState, useEffect } from 'react'
import { useData } from '@/hooks/useData.js'
import { api } from '@/api/client.js'
import { t, today } from '@/utils/display.js'
import { Photo } from '@/components/Photo.jsx'
import { Modal, Notice } from '@/components/Controls.jsx'
import { Security } from './Security.jsx'
import { Books } from './Books.jsx'
const tab = new URLSearchParams(location.search).get('tab') || 'inbox'
const nice = (s) =>
  ({ student: 'Fee account', admission: 'Fee account ID', parent: 'Linked member' })[s] ||
  s.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())
const form = (x) => Object.fromEntries(new FormData(x))
function Field({ f, row, d }) {
  const { key, type, required } = f
  const choices =
    type === 'member'
      ? d.members.map((x) => [x._id, [x.fullName, x._id].filter(Boolean).join(' · ')])
      : type === 'house'
        ? d.houses.map((h) => [h.owner, h.label + ' · ' + h.owner])
        : type === 'student'
          ? d.rows
              .filter((x) => x.kind === 'students' && !x.deleted)
              .map((x) => [x._id, x.name + ' · ' + x.admission])
          : type === 'fund'
            ? [
                ['masjid', 'Masjid'],
                ['madrasa', 'Madrasa'],
              ]
            : type.includes('|')
              ? type.split('|').map((k) => [k, k])
              : null
  const props = {
    name: key,
    required,
    defaultValue:
      row?.[key] ??
      (type === 'month' ? today().slice(0, 7) : type === 'date' && key !== 'end' ? today() : ''),
  }
  return (
    <label>
      {key === 'admission'
        ? 'Fee account ID'
        : key === 'parent'
          ? 'Linked member'
          : key === 'student'
            ? 'Fee account'
            : nice(key)}
      {type === 'money' ? ' (₹)' : ''}
      {required ? ' *' : ''}
      {choices ? (
        <select {...props}>
          <option value="">Select</option>
          {choices.map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      ) : type === 'image' ? (
        <Photo name={key} required={required} initial={row?.[key]} />
      ) : (
        <input
          {...props}
          type={type === 'money' ? 'number' : type}
          step={['money', 'number'].includes(type) ? '.01' : undefined}
          maxLength={key === 'name' ? 75 : 300}
        />
      )}
    </label>
  )
}
function Child({ child, rows }) {
  return (
    <section className="panel stack-sm">
      <h3>
        {child.name} · {child.admission}
      </h3>
      {!rows.length && <p>No fees recorded.</p>}
      {rows
        .filter((r) => r.kind === 'fees')
        .map((r) => (
          <div className="line" key={r._id}>
            <span>
              {r.month} · {r.description} · ₹{r.amount}
            </span>
            {r.receipt ? (
              <a className="link" href={'/api/copy/' + encodeURIComponent(r.receipt) + '/pdf'}>
                Receipt ↓
              </a>
            ) : (
              <small>Pending</small>
            )}
          </div>
        ))}
    </section>
  )
}
function Register({ d, org, refresh }) {
  const spec = d.schema[tab]
  const [saved, notice] = useState(null)
  const [method, changeMethod] = useState('Cash')
  const [dirty, mark] = useState(false)
  const accounts = new Map(
    d.rows.filter((r) => r.kind === 'students').map((r) => [r._id, r.name + ' · ' + r.admission])
  )
  const canAdd = tab !== 'fees' || d.rows.some((r) => r.kind === 'students' && !r.deleted)
  const [edit, open] = useState(null),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [q, search] = useState(''),
    [trash, toggle] = useState(false)
  const rows = d.rows.filter(
    (r) =>
      r.kind === tab &&
      r.deleted === trash &&
      [...Object.values(r), accounts.get(r.student)].some(
        (v) => typeof v === 'string' && !v.startsWith('data:') && v.toLowerCase().includes(q.toLowerCase())
      )
  )
  const [offset, go] = useState(0),
    [by, sort] = useState('')
  const current = Math.min(offset, Math.max(0, Math.ceil(rows.length / 12) - 1))
  if (by)
    rows.sort((a, b) => String(a[by] ?? '').localeCompare(String(b[by] ?? ''), undefined, { numeric: true }))
  const payable = ['fees', 'bills', 'payroll', 'refunds', 'collections'].includes(tab)
  async function run(row, action, values = {}) {
    if (busy) return
    if (
      ['post', 'archive', 'restore', 'advance'].includes(action) &&
      !window.confirm(
        action === 'post'
          ? 'Confirm money has changed hands. This will update income or expenses and issue a receipt.'
          : 'Confirm ' + action + '?'
      )
    )
      return
    wait(true)
    notice(null)
    fail('')
    try {
      const result = await api(action === 'advance' ? 'advance' : 'record', {
        id: row?._id,
        version: row?.version,
        action,
        kind: tab,
        values,
        ...(action === 'post' || action === 'advance' ? values : {}),
      })
      open(null)
      mark(false)
      notice({
        receipt: result.receipt,
        text:
          action === 'post'
            ? 'Payment recorded.'
            : action === 'advance'
              ? 'Bill request processed. Check the household register.'
              : 'Changes saved.',
      })
      if (action === 'save' && !row?._id) {
        toggle(false)
        search('')
        go(0)
        sort('')
      }
      refresh()
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="line">
        <h2>{spec.title}</h2>
        <button
          disabled={!canAdd || busy}
          className="btn primary"
          onClick={() => {
            fail('')
            open({})
          }}
        >
          {tab === 'students' ? '+ Fee account' : tab === 'fees' ? '+ Record fee' : '+ Add record'}
        </button>
      </div>
      {!canAdd && (
        <Notice>
          Create an active fee account first. <a href="/tools.html?tab=students">Add fee account →</a>
        </Notice>
      )}
      {saved && !edit && !error && (
        <Notice positive>
          {saved.text}{' '}
          {saved.receipt && (
            <a className="link" href={'/api/copy/' + encodeURIComponent(saved.receipt) + '/pdf'}>
              Download receipt · {saved.receipt} ↓
            </a>
          )}
        </Notice>
      )}
      <div className="controls">
        <input
          aria-label="Search register"
          placeholder="Search records"
          value={q}
          onChange={(e) => {
            search(e.target.value)
            go(0)
          }}
        />
        <select
          aria-label={t('Sort', 'क्रम')}
          value={by}
          onChange={(e) => {
            sort(e.target.value)
            go(0)
          }}
        >
          <option value="">{t('Sort', 'क्रम')}</option>
          {spec.fields
            .filter((f) => f.type !== 'photo')
            .map((f) => (
              <option key={f.key} value={f.key}>
                {nice(f.key)}
              </option>
            ))}
        </select>
        {rows.length > 12 && (
          <>
            <button className="btn outline" disabled={!current} onClick={() => go(current - 1)}>
              ←
            </button>
            {current + 1}/{Math.ceil(rows.length / 12)}
            <button
              className="btn outline"
              disabled={(current + 1) * 12 >= rows.length}
              onClick={() => go(current + 1)}
            >
              →
            </button>
          </>
        )}
        <button
          className="link"
          onClick={() => {
            toggle(!trash)
            go(0)
          }}
        >
          {trash ? 'Active records' : 'Archived records'}
        </button>
      </div>
      {tab === 'families' && (
        <Notice>
          Link the account under Pay first. Automatic billing runs for the current month each hour while the
          server is running. Exempt skips new bills. Use advance to issue a future bill and collect against
          it.
        </Notice>
      )}
      {payable && (
        <Notice>
          Records are unpaid until posted. Record only settled transactions. Never enter these amounts a
          second time in Manual entry.
        </Notice>
      )}
      {!edit && <Notice error>{error}</Notice>}
      {!rows.length && <p>No matching records.</p>}
      {rows.slice(current * 12, current * 12 + 12).map((r) => (
        <article className="panel stack-sm" key={r._id}>
          <div className="vfields">
            {spec.fields
              .filter((f) => r[f.key])
              .map((f) => (
                <div key={f.key}>
                  <small>{nice(f.key)}</small>
                  {f.type === 'image' ? (
                    <img loading="lazy" decoding="async" src={r[f.key]} alt={f.key} className="vphoto" />
                  ) : (
                    <strong>
                      {f.type === 'money' ? '₹' : ''}
                      {f.type === 'student' ? accounts.get(r.student) : r[f.key]}
                    </strong>
                  )}
                </div>
              ))}
          </div>
          {tab === 'families' && <p>House ID · {r._id.slice(0, 8).toUpperCase()}</p>}
          {tab === 'students' && !trash && (
            <Child child={r} rows={d.rows.filter((x) => x.student === r._id && !x.deleted)} org={org} />
          )}
          <div className="flowlinks">
            {trash ? (
              <button onClick={() => run(r, 'restore')}>Restore</button>
            ) : r.receipt ? (
              <a href={'/api/copy/' + r.receipt + '/pdf'}>Posted · {r.receipt} ↓</a>
            ) : (
              <>
                <button
                  onClick={() => {
                    fail('')
                    open(r)
                  }}
                >
                  Edit
                </button>
                <button onClick={() => run(r, 'archive')}>Archive</button>
                {payable && d.canPay && (
                  <button
                    onClick={() => {
                      fail('')
                      changeMethod('Cash')
                      open({ ...r, intent: 'post' })
                    }}
                  >
                    Post payment
                  </button>
                )}
                {tab === 'families' && r.amount && r.billing !== 'Exempt' && (
                  <button onClick={() => open({ ...r, intent: 'advance' })}>Issue advance bill</button>
                )}
              </>
            )}
          </div>
        </article>
      ))}
      {edit && (
        <Modal
          title={spec.title}
          close={() => {
            if (!busy && (!dirty || confirm('Discard unsaved changes?'))) {
              mark(false)
              open(null)
              fail('')
            }
          }}
        >
          <form
            onChange={() => mark(true)}
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              run(edit, edit.intent || 'save', form(e.currentTarget))
            }}
          >
            {edit.intent === 'post' ? (
              <>
                <h3>Post ₹{edit.amount}</h3>
                <strong>
                  {accounts.get(edit.student) || edit.name || edit.originalReceipt} ·{' '}
                  {edit.month || edit.date}
                </strong>
                <small>{edit.description || edit.category || edit.position}</small>
                <label>
                  Method
                  <select name="mode" value={method} onChange={(e) => changeMethod(e.target.value)}>
                    {['Cash', 'UPI', 'QR code', 'Bank transfer', 'Cheque', 'Other'].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Reference (required except cash)
                  <input name="ref" required={method !== 'Cash'} maxLength={65} />
                </label>
              </>
            ) : edit.intent === 'advance' ? (
              <label>
                Future month
                <input type="month" required name="month" min={today().slice(0, 7)} />
              </label>
            ) : (
              spec.fields.map((f) => <Field key={f.key} row={edit} f={f} d={d} />)
            )}
            <Notice error>{error}</Notice>
            <button className="btn primary" disabled={busy}>
              {busy
                ? 'Saving…'
                : edit.intent === 'post'
                  ? 'Confirm payment & issue receipt'
                  : edit.intent === 'advance'
                    ? 'Issue bill'
                    : 'Save'}
            </button>
          </form>
        </Modal>
      )}
    </>
  )
}
function Inbox({ d }) {
  const { data: alerts, error, loading } = useData('alerts', 0)
  return (
    <>
      <h2>{t('Notification centre', 'सूचनाएँ')}</h2>
      <Notice error>{error}</Notice>
      {alerts?.map((a, i) => (
        <div className="panel line" key={i}>
          {a.href ? (
            <a className="link" href={a.href}>
              {a.message} →
            </a>
          ) : (
            a.message
          )}
          {a.phone && (
            <button type="button" className="link" onClick={() => openChat(a.phone, a.message)}>
              WhatsApp reminder ↗
            </button>
          )}
        </div>
      ))}
      {d.family
        .filter((x) => x.kind === 'alerts')
        .map((x) => (
          <Notice key={x._id}>{x.message}</Notice>
        ))}
      {d.notices.map((n) => (
        <p key={n._id}>
          {n.kind} · {n.label} · <strong>{n.state}</strong> {n.reason}
        </p>
      ))}
      {loading && <p role="status">Loading reminders…</p>}
      {!loading &&
        !error &&
        !alerts?.length &&
        !d.notices.length &&
        !d.family.some((x) => x.kind === 'alerts') && <p>No reminders.</p>}
    </>
  )
}
function Audit() {
  const { data, error } = useData('audit', 0)
  return (
    <>
      <h2>Activity log</h2>
      <Notice error>{error}</Notice>
      {data?.map((a) => (
        <div key={a._id} className="panel">
          <strong>
            {a.actor} · {a.action || a.path} · {a.status}
          </strong>
          <p>
            {a.target} · {new Date(a.at).toLocaleString()}
          </p>
        </div>
      ))}
    </>
  )
}
export function Tools({ data }) {
  const [rev, set] = useState(0)
  const [query, search] = useState('')
  const { data: d, error } = useData('tools', rev)
  useEffect(() => {
    if (!d) return
    const el = document.querySelector('.finance-nav a[aria-current]')
    if (el) el.closest('aside').scrollTop = Math.max(0, el.offsetTop - 170)
  }, [d])
  if (!d)
    return (
      <main className="wrap">
        <Notice error={!!error}>{error || 'Loading…'}</Notice>
        {error && (
          <button className="btn outline" onClick={() => set((n) => n + 1)}>
            Retry
          </button>
        )}
      </main>
    )
  const links = [
    ['inbox', 'Notifications'],
    ['village', t('Village & committee', 'गाँव और समिति')],
    ['assistant', 'Accounts assistant'],
    ['welfare', 'Zakat & welfare'],
    ...(data.user.role === 'admin' || data.user.rights?.some((x) => ['collect', 'handover'].includes(x))
      ? [['field', 'Digital collection']]
      : []),
    ['children', 'My fee receipts'],
    ['security', 'Login & security'],
    ...(d.canReport || d.canBook ? [['books', 'Account books']] : []),
    ...(d.canAudit ? [['audit', 'Audit log']] : []),
    ...Object.entries(d.schema).map(([k, v]) => [k, v.title]),
  ]
  const groups = [
    ['Daily work', 'village field inbox assistant'],
    ['Collections', 'families collections campaigns students fees children'],
    ['Expenses & assets', 'bills payroll recurring property welfare beneficiaries'],
    ['Accounts', 'books budgets reconciliation opening transfers refunds categories audit'],
    ['Access & website', 'security brand committee events alerts lessons ramadan slides'],
  ]
  const grouped = groups
    .map(([label, keys]) => [
      label,
      keys
        .split(' ')
        .map((key) => links.find(([k]) => k === key))
        .filter(Boolean),
    ])
    .filter(([, items]) => items.length)
  const extra = links.filter(([k]) => !grouped.some(([, items]) => items.some(([key]) => key === k)))
  if (extra.length) grouped.push(['Other', extra])
  const active = links.some(([k]) => k === tab)
  const filtered = grouped
    .map(([label, items]) => [
      label,
      items.filter(([k, title]) =>
        (label + ' ' + title + ' ' + k).toLowerCase().includes(query.trim().toLowerCase())
      ),
    ])
    .filter(([, items]) => items.length)
  return (
    <main className="wrap vtools">
      <label className="workspace-switch">
        Finance workspace
        <select
          value={active ? tab : 'inbox'}
          onChange={(e) => location.assign('/tools.html?tab=' + encodeURIComponent(e.target.value))}
        >
          {grouped.map(([group, items]) => (
            <optgroup label={group} key={group}>
              {items.map(([k, title]) => (
                <option value={k} key={k}>
                  {title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <aside className="finance-nav">
        <strong>Finance workspace</strong>
        <label className="finance-search">
          <Search size={16} />
          <input
            type="search"
            placeholder="Find a tool"
            aria-label="Find a tool"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        {!filtered.length && <p>No matching tools</p>}
        {filtered.map(([group, items]) => (
          <div key={group}>
            <h3>{group}</h3>
            {items.map(([k, title]) => (
              <a key={k} aria-current={tab === k ? 'page' : undefined} href={'/tools.html?tab=' + k}>
                {title}
                {tab === k && <ArrowUpRight size={16} />}
              </a>
            ))}
          </div>
        ))}
      </aside>
      <div className="stack">
        <div className="flowlinks">
          {[
            ['ledger', '/receipts.html', 'Ledger'],
            ['houses', '/pay.html', 'Households'],
            ['rentals', '/masjid-rentals.html', 'Masjid rent'],
            ['rentals', '/madrasa-rentals.html', 'Madrasa rent'],
            ['review', '/pay.html?review', 'Approvals'],
            ['reports', '/reports.html', 'Reports'],
          ]
            .filter(([k]) => data.user.role === 'admin' || data.user.rights?.includes(k))
            .map(([k, path, title]) => (
              <a href={path} key={path}>
                {title}
              </a>
            ))}
        </div>
        {!active && <Notice>This tool is unavailable. Select a finance tool from the workspace.</Notice>}
        {tab === 'fees' && (
          <a className="link" href="/tools.html?tab=students">
            Manage fee accounts →
          </a>
        )}
        {tab === 'students' && (
          <a className="link" href="/tools.html?tab=fees">
            Record Madrasa fees →
          </a>
        )}
        {tab === 'village' ? (
          <Village data={data} />
        ) : tab === 'assistant' ? (
          <Assistant user={data.user} />
        ) : tab === 'field' ? (
          <Collections user={data.user} />
        ) : tab === 'welfare' ? (
          <Welfare />
        ) : tab === 'security' ? (
          <Security />
        ) : tab === 'books' ? (
          <Books />
        ) : tab === 'children' ? (
          <>
            <h2>Madrasa fee receipts</h2>
            {!d.children.length && <p>No fee accounts linked yet.</p>}
            {d.children.map((c) => (
              <Child
                key={c._id}
                child={c}
                org={data.org}
                rows={d.family.filter((r) => r.student === c._id)}
              />
            ))}
          </>
        ) : tab === 'audit' ? (
          <Audit />
        ) : Object.hasOwn(d.schema, tab) ? (
          <Register org={data.org} d={d} refresh={() => set((n) => n + 1)} />
        ) : (
          <Inbox d={d} />
        )}
      </div>
    </main>
  )
}
