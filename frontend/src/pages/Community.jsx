import { Payments } from '@/components/Recovery.jsx'
import { HouseMethod } from '@/components/CollectionQR.jsx'
import { Calendar } from './PublicExtras.jsx'
import { requestId } from '@/utils/requestId.js'
import { useRef, useEffect, useState } from 'react'
import { api } from '@/api/client.js'
import { useData } from '@/hooks/useData.js'
import { money, page, t, today, nameOf } from '@/utils/display.js'
import { Notice } from '@/components/Controls.jsx'
import { Receipt } from '@/components/Receipt.jsx'
const links = {
  Zakat: [
    ['Quran 9:60', 'https://quran.com/9/60'],
    ['Bukhari 8', 'https://sunnah.com/bukhari:8'],
  ],
  Sadaqah: [
    ['Quran 2:261', 'https://quran.com/2/261'],
    ['Muslim 2588', 'https://sunnah.com/muslim:2588'],
  ],
  Namaz: [
    ['Quran 4:103', 'https://quran.com/4/103'],
    ['Bukhari 8', 'https://sunnah.com/bukhari:8'],
  ],
}
const prayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha', 'Jumuah']
export function Community({ data }) {
  if (!data.user)
    return (
      <main className="wrap stack">
        <h1>Namaz & calendar</h1>
        <div className="vfields">
          {prayers.map((k) => (
            <div key={k}>
              {k}
              <strong>{data.content?.[k] || '—'}</strong>
            </div>
          ))}
        </div>
        <Calendar />
      </main>
    )
  return <MemberCommunity data={data} />
}
function MemberCommunity({ data }) {
  const admin =
    data.user.role === 'admin' || data.user.rights?.includes(page === 'guide' ? 'community' : 'houses')
  const [focus, focusHouse] = useState(() => {
    if (location.hash !== '#collection' || data.user.role !== 'admin' || data.user.delegated) return null
    try {
      const item = JSON.parse(sessionStorage.getItem('collection'))
      if (
        item &&
        Date.now() - item.at < 300000 &&
        ['masjid', 'madrasa'].includes(item.fund) &&
        /^\d{4}-\d{2}$/.test(item.period)
      )
        return item
    } catch {}
    return null
  })
  useEffect(() => {
    if (location.hash === '#collection') {
      try {
        sessionStorage.removeItem('collection')
      } catch {}
      history.replaceState(null, '', '#bills')
    }
  }, [])
  const [rentHelp, showRentHelp] = useState(false)
  const [rev, reload] = useState(0),
    [msg, set] = useState(''),
    [busy, wait] = useState(false),
    [receipt, show] = useState(null),
    [search, find] = useState('')
  const { data: c, error } = useData('community', rev)
  const [target, choose] = useState('@choose')
  const [status, filter] = useState('all')
  const [failed, markFailed] = useState(false)
  const requests = useRef(new Map())
  const [jump, go] = useState(location.hash === '#collection' ? 'bills' : location.hash.slice(1))
  useEffect(() => {
    if (!c || !jump) return
    const section = document.getElementById(jump)
    if (section) {
      section.scrollIntoView({ block: 'start' })
      go('')
    }
  }, [c, jump])
  if (!c)
    return (
      <main className="wrap">
        <Notice>{error || 'Loading…'}</Notice>
      </main>
    )
  const rentals = c.rentals.filter((l) => l.outstanding > 0)
  const pending = c.bills.filter((b) => b.outstanding > 0)
  const total = (rows) => rows.reduce((sum, b) => sum + b.outstanding, 0)
  const active = c.houses.filter((h) => h.active)
  const unlinked =
    c.members?.filter((m) => !c.houses.some((h) => h.owner === m._id || h.linked === m._id)) || []
  const jumpTo = (id) => {
    focusHouse(null)
    find('')
    filter('all')
    go(id)
  }
  function submitActionText(b) {
    const house = active.find((h) => h.owner === b.owner)
    return (
      'Issue ₹' +
      b.amount +
      ' per house · ' +
      nameOf(b.fund) +
      ' · ' +
      b.month +
      ' · ' +
      (house ? house.label + ' (' + house.owner + ')' : 'ALL ' + active.length + ' active households') +
      '?'
    )
  }
  function submit(action, extra = {}) {
    return async (e) => {
      e.preventDefault()
      if (busy) return
      const form = e.currentTarget,
        b = Object.fromEntries(new FormData(form))
      if (
        action === 'bill' &&
        (b.owner !== target || target === '@choose' || (target && !active.some((h) => h.owner === target)))
      ) {
        markFailed(true)
        set('Select an active household first.')
        return
      }
      if (action === 'bill' && !window.confirm(submitActionText(b))) return
      if (action === 'collect') {
        if (!window.confirm('Record ₹' + b.amount + ' received by ' + b.mode + ' from ' + b.party + '?'))
          return
        if (!requests.current.has(extra.id)) requests.current.set(extra.id, requestId())
        b.requestId = requests.current.get(extra.id)
      }
      if (
        action === 'house' &&
        !extra.owner &&
        !window.confirm('Link ' + b.owner + ' to ' + b.label + '? Check the account and house first.')
      )
        return
      markFailed(false)
      wait(true)
      set('')
      try {
        const r = await api('community', { ...b, action, ...extra, consent: b.consent === 'on' })
        if (r.entry) show(r.entry)
        if (action === 'collect') requests.current.delete(extra.id)
        if (action === 'house' && !extra.owner) {
          choose(b.owner)
          jumpTo('billing')
        }
        if (action === 'house' && extra.owner === target) choose('@choose')
        if (action === 'bill') {
          find('')
          filter('all')
          go('bills')
        }
        set(
          r.message ||
            (action === 'house' && !extra.owner
              ? 'House linked. Review the selected household and issue its monthly bill.'
              : action === 'collect'
                ? 'Payment recorded. Receipt created.'
                : 'Saved')
        )
        reload((n) => n + 1)
        if (action === 'house' || action === 'collect') form.reset()
      } catch (err) {
        markFailed(true)
        set(err.message)
      } finally {
        wait(false)
      }
    }
  }
  const save = (label) => (
    <button className="btn primary" disabled={busy}>
      {busy ? 'Saving…' : label}
    </button>
  )
  const pdf = (id) => (
    <a key={id} href={'/api/copy/' + encodeURIComponent(id) + '/pdf'} className="link">
      {id} · PDF ↓
    </a>
  )
  const matches = (s) => s.toLowerCase().includes(search.toLowerCase())
  const links = new Map(c.houses.map((h) => [h.owner, h.linked || h.owner]))
  const visible = c.bills
    .filter((b) => !focus || (b.owner === focus.owner && b.fund === focus.fund && b.month <= focus.period))
    .filter(
      (b) =>
        matches(b.label + b.owner + b.month + b.fund) &&
        (status === 'all' || (status === 'open') === b.outstanding > 0)
    )
    .sort(
      (a, b) =>
        Number(a.owner !== target) - Number(b.owner !== target) ||
        Number(a.outstanding <= 0) - Number(b.outstanding <= 0)
    )
  return (
    <main className="wrap stack">
      <h1>
        {page === 'guide'
          ? 'Namaz, Zakat & Sadaqah'
          : admin
            ? 'Households & payments'
            : t('My dues & payments', 'मेरा भुगतान')}
      </h1>
      {msg && (
        <div role={failed ? 'alert' : 'status'} className={'sjmsg flowmsg' + (failed ? ' flowerror' : '')}>
          {msg}
          <button className="link" onClick={() => set('')}>
            {' '}
            ×
          </button>
        </div>
      )}
      {c.text.notice && <Notice>{c.text.notice}</Notice>}
      {page === 'guide' ? (
        <>
          <section className="panel stack">
            <Calendar />
            <h2>Jamaat timings · IST</h2>
            <div className="sjgrid">
              {prayers.map((k) => (
                <div key={k}>
                  <strong>{k}</strong>
                  <h3>{c.text[k] || '—'}</h3>
                </div>
              ))}
            </div>
          </section>
          {Object.entries(links).map(([k, refs]) => (
            <section key={k} className="panel stack">
              <h2>{k}</h2>
              <p>{c.text[k]}</p>
              <div className="controls">
                {refs.map(([name, href]) => (
                  <a className="link" href={href} key={name} target="_blank" rel="noreferrer">
                    {name} ↗
                  </a>
                ))}
              </div>
            </section>
          ))}
          {admin && (
            <form className="panel stack" onSubmit={submit('content')}>
              <h2>Edit timings, notice & lessons</h2>
              <div className="columns">
                {prayers.map((k) => (
                  <label key={k}>
                    {k}
                    <input type="time" name={k} defaultValue={c.text[k]} />
                  </label>
                ))}
              </div>
              {['notice', 'homeTitle', 'homeSubtitle', 'homeDescription', ...Object.keys(links)].map((k) => (
                <label key={k}>
                  {k}
                  <textarea rows="3" maxLength={500} name={k} defaultValue={c.text[k]} />
                </label>
              ))}
              {save('Save community page')}
            </form>
          )}
        </>
      ) : (
        <>
          <section className="flowhead">
            <div>
              <small>{admin ? 'Active households' : t('Linked household', 'आपका घर')}</small>
              <strong>{admin ? active.length : c.houses[0]?.label || t('Link pending', 'लिंक बाकी')}</strong>
              <span>
                {admin
                  ? unlinked.length + ' members waiting for a link'
                  : c.profile.fullName || data.user.name}
              </span>
            </div>
            <button onClick={() => jumpTo('bills')}>
              <small>{t('House dues', 'घर का बकाया')}</small>
              <strong>{money(total(pending))}</strong>
              <span>
                {pending.length} {t('unpaid bills', 'बाकी बिल')} →
              </span>
            </button>
            <button
              onClick={() => {
                showRentHelp(true)
                jumpTo('rent')
              }}
            >
              <small>{t('Rent due', 'बाकी किराया')}</small>
              <strong>{money(total(rentals))}</strong>
              <span>
                {rentals.length} {t('unpaid rentals', 'बाकी किराये')} →
              </span>
            </button>
          </section>
          <div className="flowlinks">
            {admin ? (
              <>
                <button onClick={() => jumpTo('link')}>1 · Link member</button>
                <button onClick={() => jumpTo('billing')}>2 · Issue dues</button>
                <button onClick={() => jumpTo('bills')}>3 · Collect payment</button>
                <a href="/masjid-rentals.html">Masjid rentals</a>
                <a href="/madrasa-rentals.html">Madrasa rentals</a>
                <a href="/receipts.html">Receipt register</a>
              </>
            ) : (
              <>
                <button onClick={() => jumpTo('bills')}>{t('House bills', 'घर के बिल')}</button>
                <button
                  onClick={() => {
                    showRentHelp(true)
                    jumpTo('rent')
                  }}
                >
                  {t('Pay rent', 'किराया भरें')}
                </button>
                <button onClick={() => jumpTo('mine')}>{t('My receipts', 'मेरी रसीदें')}</button>
              </>
            )}
          </div>
          <Notice>
            {admin ? (
              <>
                <a className="link" href="/pay.html?review">
                  Verify transfers →
                </a>{' '}
                Only the administrator can record a manual payment.
              </>
            ) : (
              t(
                'Pay by UPI and submit your UTR for admin verification.',
                'UPI से भुगतान करके UTR भेजें। एडमिन की पुष्टि पर रसीद मिलेगी।'
              )
            )}
          </Notice>
          {admin ? (
            <div className="columns">
              <form onSubmit={submit('house')} className="panel stack">
                <h3 id="link">1 · Link a household</h3>
                <p>
                  Confirm the member’s identity before linking. Mobile numbers are not verified by OTP. One
                  login represents one house.
                </p>
                <label>
                  Member name & mobile or username
                  <select name="owner" required defaultValue="">
                    <option value="" disabled>
                      Select a member
                    </option>
                    {['Unlinked', 'Already linked'].map((group) => (
                      <optgroup key={group} label={group}>
                        {c.members
                          .filter(
                            (m) =>
                              c.houses.some((h) => h.owner === m._id || h.linked === m._id) ===
                              (group === 'Already linked')
                          )
                          .map((m) => (
                            <option key={m._id} value={m._id}>
                              {[
                                m.fullName,
                                m._id,
                                c.houses.find((h) => h.owner === m._id || h.linked === m._id)?.label,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label>
                  House number & family
                  <input required name="label" maxLength={60} />
                </label>
                {save('Save household')}
              </form>
              <form className="panel stack" onSubmit={submit('bill')}>
                <h3 id="billing">2 · Monthly contribution</h3>
                <select
                  name="owner"
                  aria-label="Household"
                  value={target}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="@choose" disabled>
                    Select a household
                  </option>
                  <option value="">All active households</option>
                  {c.houses
                    .filter((h) => h.active)
                    .map((h) => (
                      <option key={h.owner} value={h.owner}>
                        {h.label} · {h.owner}
                      </option>
                    ))}
                </select>
                <select name="fund" aria-label="Fund">
                  <option value="masjid">Masjid</option>
                  <option value="madrasa">Madrasa</option>
                </select>
                <label>
                  Month
                  <input type="month" required name="month" defaultValue={today().slice(0, 7)} />
                </label>
                <label>
                  Per house ₹<input name="amount" type="number" min="1" step=".01" required />
                </label>
                <button
                  className="btn primary"
                  disabled={
                    busy || !active.length || (target !== '' && !active.some((h) => h.owner === target))
                  }
                >
                  {target === '' ? 'Issue to ' + active.length + ' active households' : 'Issue dues'}
                </button>
                {!active.length && <small>Link a household first.</small>}
                <small>
                  Bulk billing skips existing dues. Choose one house to change a bill before collection or
                  checkout.
                </small>
              </form>
            </div>
          ) : (
            !c.houses.length && (
              <Notice>
                {t(
                  'Ask the committee to verify your account and link your house. A donation will not clear a house bill.',
                  'समिति से अपना घर जुड़वाएँ। दान करने से घर का बकाया नहीं घटता।'
                )}
              </Notice>
            )
          )}
          <input
            type="search"
            placeholder="Search household, month or rental item"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          {admin && (
            <details className="panel">
              <summary>Households · {c.houses.length}</summary>
              {c.houses
                .filter((h) => matches(h.label + h.owner))
                .map((h) => (
                  <form
                    key={h.owner}
                    className="line"
                    onSubmit={submit('house', { owner: h.owner, active: !h.active })}
                  >
                    <input name="label" type="hidden" value={h.label} />
                    {h.label} · {h.owner}
                    {save(h.active ? 'Pause billing' : 'Resume billing')}
                  </form>
                ))}
            </details>
          )}
          <div className="line" id="bills">
            <h2>{admin ? '3 · Collect household dues' : t('House bills', 'घर के बिल')}</h2>
            <div className="flowlinks">
              {[
                ['all', t('All', 'सभी')],
                ['open', t('Unpaid', 'बाकी')],
                ['paid', t('Paid', 'जमा')],
              ].map(([v, label]) => (
                <button key={v} onClick={() => filter(v)} aria-pressed={status === v}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {focus && (
            <section className="panel stack-sm">
              <strong>
                {c.houses.find((h) => h.owner === focus.owner)?.label || 'Selected household'} ·{' '}
                {nameOf(focus.fund)} · through {focus.period}
              </strong>
              <div className="flowlinks">
                <a
                  href={
                    '/tools.html?tab=village&section=house&account=' + focus.fund + '&period=' + focus.period
                  }
                >
                  ← Household register
                </a>
                <button onClick={() => jumpTo('bills')}>Show all bills</button>
              </div>
            </section>
          )}
          {c.bills.length > 0 && !visible.length && (
            <p>{t('No bills match this filter.', 'कोई बिल नहीं मिला।')}</p>
          )}
          {!c.bills.length && (
            <p>
              {admin
                ? 'Choose a household, month, fund and amount under Monthly contribution, then select Issue dues.'
                : t(
                    'No bill issued yet. Your dues will appear here when the committee issues a monthly contribution.',
                    'अभी बिल जारी नहीं हुआ है। समिति के मासिक चंदा जारी करने पर बकाया यहाँ दिखेगा।'
                  )}
            </p>
          )}
          {visible.map((b) => (
            <section key={b._id} className="panel stack">
              <div className="line">
                <h3>
                  {b.label} · {b.month}
                </h3>
                <strong>
                  {nameOf(b.fund)} ·{' '}
                  {b.outstanding < 0
                    ? 'Credit · review'
                    : b.outstanding === 0
                      ? t('Paid', 'जमा')
                      : b.paid
                        ? t('Part paid', 'आंशिक भुगतान')
                        : t('Unpaid', 'बाकी')}
                </strong>
              </div>
              <div className="sjgrid">
                <div>
                  Charge<h3>{money(b.amount)}</h3>
                </div>
                <div>
                  Paid<h3>{money(b.paid)}</h3>
                </div>
                <div>
                  Due<h3>{money(b.outstanding)}</h3>
                </div>
              </div>
              {b.receipts.map(pdf)}
              {b.awaiting ? (
                <a href="/pay.html?review" className="link">
                  Pending confirmation →
                </a>
              ) : (
                b.outstanding > 0 && (
                  <>
                    {!admin && (
                      <a className="btn primary" href={'/pay.html?fund=' + b.fund + '&month=' + b.month}>
                        {t('Pay house bill', 'बिल भरें')} · {money(b.outstanding)}
                      </a>
                    )}
                    {data.user.role === 'admin' && (
                      <details open={!!focus && visible.filter((x) => x.outstanding > 0).length === 1}>
                        <summary>Record received payment</summary>
                        <form className="stack" onSubmit={submit('collect', { id: b._id, fund: b.fund })}>
                          <label>
                            Payer
                            <input
                              name="party"
                              defaultValue={
                                c.members?.find((m) => m._id === links.get(b.owner))?.fullName || ''
                              }
                              required
                            />
                          </label>
                          <label>
                            Mobile
                            <input
                              name="phone"
                              type="tel"
                              defaultValue={
                                /^[6-9][0-9]{9}$/.test(links.get(b.owner)) ? links.get(b.owner) : ''
                              }
                              required
                            />
                          </label>
                          <label>
                            ₹
                            <input
                              type="number"
                              required
                              min="1"
                              step=".01"
                              name="amount"
                              key={b.outstanding}
                              max={b.outstanding / 100}
                              defaultValue={b.outstanding / 100}
                            />
                          </label>
                          <HouseMethod fund={b.fund} modes={data.formOptions.modes} />
                          <label className="check-row">
                            <input type="checkbox" name="consent" />
                            WhatsApp sharing permission
                          </label>
                          {save('Collect & create receipt')}
                        </form>
                      </details>
                    )}
                  </>
                )
              )}
            </section>
          ))}
          <h2 id="rent" tabIndex={-1}>
            Rental payments
          </h2>
          {rentHelp && (
            <Notice>
              {!rentals.length
                ? t(
                    'No unpaid rental is linked. If an item is missing, ask the committee to check the rental register.',
                    'कोई किराया बाकी नहीं है। यदि सामान नहीं दिख रहा है तो समिति से संपर्क करें।'
                  )
                : t('Check the name and item, then pay by UPI.', 'नाम और सामान जाँचकर भुगतान का तरीका चुनें।')}
            </Notice>
          )}
          {!rentHelp && !rentals.length && <p>{t('No unpaid rentals linked.', 'कोई किराया बाकी नहीं है।')}</p>}
          {rentals
            .filter((l) => matches(l.item + l.party))
            .map((l) => (
              <div key={l.id} className="panel line">
                <strong>
                  {l.party} · {l.item} × {l.qty} · {nameOf(l.fund)}
                </strong>
                <span>{money(l.outstanding)}</span>
                {l.awaiting ? (
                  <a href="/pay.html?review" className="link">
                    Pending confirmation →
                  </a>
                ) : (
                  <a
                    className="btn primary"
                    href={
                      admin ? '/' + l.fund + '-rentals.html' : '/pay.html?fund=' + l.fund + '&rent=' + l.id
                    }
                  >
                    {admin ? 'Rental register' : t('Pay rent', 'किराया भरें')}
                  </a>
                )}
              </div>
            ))}
          <button className="btn outline" onClick={() => window.print()}>
            Print statement / Save PDF
          </button>
          <h2 id="mine">{admin ? 'My online receipts' : t('My receipts', 'मेरी रसीदें')}</h2>
          <a className="btn primary" href="/pay.html?review">
            UPI status &amp; receipts →
          </a>
          <Payments pdf={pdf} reload={reload} />
          {!c.mine.length && <p>No receipts yet.</p>}
          {c.mine.map((e) => (
            <div key={e.id} className="panel line">
              {e.party} · {money(e.paise)} · {e.when.slice(0, 10)}
              {pdf(e.id)}
            </div>
          ))}
          {receipt && (
            <Receipt
              entry={receipt}
              user={data.user}
              close={() => show(null)}
              changed={() => reload((n) => n + 1)}
            />
          )}
        </>
      )}
    </main>
  )
}
