import { PrintCard } from '@/components/PrintCard.jsx'
import { Field as Collections, Welfare, Assistant } from './Outreach.jsx'
import { useState } from 'react'
import { useData } from '@/hooks/useData.js'
import { api } from '@/api/client.js'
import { t, today } from '@/utils/display.js'
import { Photo } from '@/components/Photo.jsx'
import { Modal, Notice } from '@/components/Controls.jsx'
import { Security } from './Security.jsx'
import { Books } from './Books.jsx'
const tab = new URLSearchParams(location.search).get('tab') || 'inbox'
const nice = (s) => s.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())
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
      {nice(key)}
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
function Child({ child, rows, org }) {
  const [print, set] = useState(false)
  const scores = rows.filter((r) => r.kind === 'exams'),
    attendance = rows.filter((r) => r.kind === 'attendance')
  const summary = (
    <>
      <h2>{org.madrasa}</h2>
      {child.photo && (
        <img loading="lazy" decoding="async" src={child.photo} className="vphoto" alt="Student" />
      )}
      <h3>{child.name}</h3>
      <p>
        {child.admission} · Class {child.className}
      </p>
    </>
  )
  return (
    <section className="panel stack-sm">
      {summary}
      <div className="flowlinks">
        <button onClick={() => set('ID card')}>ID card</button>
        <button onClick={() => set('Progress report')}>Progress report</button>
      </div>
      {rows.map((r) => (
        <div key={r._id}>
          {r.date || r.month} · {r.status || r.subject || r.description}{' '}
          {r.marks && r.marks + '/' + r.maximum} {r.amount && '₹' + r.amount}{' '}
          {r.receipt && (
            <a className="link" href={'/api/copy/' + r.receipt + '/pdf'}>
              Receipt
            </a>
          )}
        </div>
      ))}
      {print && (
        <PrintCard title={print} close={() => set(false)}>
          {summary}
          <p>{org.village}</p>
          {print === 'Progress report' && (
            <>
              <p>
                Attendance · {attendance.filter((r) => r.status === 'Present').length} / {attendance.length}
              </p>
              {scores.map((r) => (
                <p key={r._id}>
                  {r.exam} · {r.subject} · {r.marks}/{r.maximum} ({Math.round((100 * r.marks) / r.maximum)}%)
                </p>
              ))}
            </>
          )}
        </PrintCard>
      )}
    </section>
  )
}
function Register({ d, org, refresh }) {
  const spec = d.schema[tab]
  const [edit, open] = useState(null),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [q, search] = useState(''),
    [trash, toggle] = useState(false)
  const rows = d.rows.filter(
    (r) =>
      r.kind === tab &&
      r.deleted === trash &&
      Object.values(r).some(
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
    fail('')
    try {
      await api(action === 'advance' ? 'advance' : 'record', {
        id: row?._id,
        version: row?.version,
        action,
        kind: tab,
        values,
        ...(action === 'post' || action === 'advance' ? values : {}),
      })
      open(null)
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
          className="btn primary"
          onClick={() => {
            fail('')
            open({})
          }}
        >
          + Add record
        </button>
      </div>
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
                      {f.type === 'student' ? d.rows.find((x) => x._id === r.student)?.name : r[f.key]}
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
                  <button onClick={() => open({ ...r, intent: 'post' })}>Post payment</button>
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
        <Modal title={spec.title} close={() => open(null)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              run(edit, edit.intent || 'save', form(e.currentTarget))
            }}
          >
            {edit.intent === 'post' ? (
              <>
                <h3>Post ₹{edit.amount}</h3>
                <label>
                  Method
                  <select name="mode">
                    {['Cash', 'UPI', 'QR code', 'Bank transfer', 'Cheque', 'Other'].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Reference (required except cash)
                  <input name="ref" />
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
              {busy ? 'Saving…' : 'Save'}
            </button>
          </form>
        </Modal>
      )}
    </>
  )
}
function Inbox({ d }) {
  const { data: alerts, error } = useData('alerts', 0)
  return (
    <>
      <h2>{t('Notification centre', 'सूचनाएँ')}</h2>
      <Notice error>{error}</Notice>
      {alerts?.map((a, i) => (
        <div className="panel line" key={i}>
          {a.message}
          {a.phone && (
            <a
              className="link"
              target="_blank"
              rel="noreferrer"
              href={'https://wa.me/91' + a.phone + '?text=' + encodeURIComponent(a.message)}
            >
              WhatsApp reminder ↗
            </a>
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
      {!alerts?.length && !d.notices.length && !d.family.some((x) => x.kind === 'alerts') && (
        <p>No reminders.</p>
      )}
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
  const { data: d, error } = useData('tools', rev)
  if (!d)
    return (
      <main className="wrap">
        <Notice>{error || 'Loading…'}</Notice>
      </main>
    )
  const links = [
    ['inbox', 'Notifications'],
    ['assistant', 'Accounts assistant'],
    ['welfare', 'Zakat & welfare'],
    ...(data.user.role === 'admin' || data.user.rights?.some((x) => ['collect', 'handover'].includes(x))
      ? [['field', 'Digital collection']]
      : []),
    ['children', 'My children'],
    ['security', 'Login & security'],
    ...(d.canReport || d.canBook ? [['books', 'Account books']] : []),
    ...(d.canAudit ? [['audit', 'Audit log']] : []),
    ...Object.entries(d.schema).map(([k, v]) => [k, v.title]),
  ]
  return (
    <main className="wrap vtools">
      <label className="workspace-switch">
        Workspace
        <select
          value={tab}
          onChange={(e) => location.assign('/tools.html?tab=' + encodeURIComponent(e.target.value))}
        >
          {links.map(([k, title]) => (
            <option key={k} value={k}>
              {title}
            </option>
          ))}
        </select>
      </label>
      <aside>
        <strong>{data.user.position || data.user.role} · Workspace</strong>
        {links.map(([k, title]) => (
          <a key={k} aria-current={tab === k ? 'page' : undefined} href={'/tools.html?tab=' + k}>
            {title}
          </a>
        ))}
      </aside>
      <div className="stack">
        <div className="flowlinks">
          {[
            ['ledger', '/receipts.html', 'Ledger'],
            ['houses', '/pay.html', 'Households'],
            ['rentals', '/masjid-rentals.html', 'Rentals'],
            ['review', '/pay.html?review', 'Approvals'],
            ['reports', '/admin.html', 'Reports'],
          ]
            .filter(([k]) => data.user.role === 'admin' || data.user.rights?.includes(k))
            .map(([k, path, title]) => (
              <a href={path} key={k}>
                {title}
              </a>
            ))}
        </div>
        {tab === 'assistant' ? (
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
            <h2>Parent portal</h2>
            {!d.children.length && <p>No children linked to this account.</p>}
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
        ) : d.schema[tab] ? (
          <Register org={data.org} d={d} refresh={() => set((n) => n + 1)} />
        ) : (
          <Inbox d={d} />
        )}
      </div>
    </main>
  )
}
