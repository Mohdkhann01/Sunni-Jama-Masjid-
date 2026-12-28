import { t } from '@/utils/display.js'
import { useState } from 'react'
import { api } from '@/api/client.js'
import { useData } from '@/hooks/useData.js'
import { Notice, Secret } from '@/components/Controls.jsx'
function RecoveryEmail({ data, refresh }) {
  const [sent, toggle] = useState(false),
    [msg, show] = useState(''),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  async function submit(ev) {
    ev.preventDefault()
    const form = ev.currentTarget
    if (busy) return
    wait(true)
    fail('')
    show('')
    try {
      await api('email', { action: sent ? 'verify' : 'send', ...Object.fromEntries(new FormData(form)) })
      form.reset()
      if (sent) {
        show('Recovery email verified.')
        refresh()
      } else show('Check your inbox or spam. Your verification code expires in 15 minutes.')
      toggle(!sent)
    } catch (err) {
      fail(err.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="panel stack">
      <h3>Recovery email</h3>
      {data.verifiedEmail && <strong>{data.verifiedEmail} · Verified</strong>}
      <Notice positive>{msg}</Notice>
      <Notice error>{error}</Notice>
      {!data.mailEnabled ? (
        <p>Email service is off. Contact the committee for account recovery.</p>
      ) : (
        <form className="stack" key={String(sent)} onSubmit={submit}>
          {sent ? (
            <label>
              Verification code
              <input name="token" autoComplete="one-time-code" required maxLength={64} />
            </label>
          ) : (
            <>
              <label>
                Private email
                <input name="email" type="email" required maxLength={150} autoComplete="email" />
              </label>
              <Secret name="current" label="Current password" login />
            </>
          )}
          <button className="btn primary" disabled={busy}>
            {busy ? 'Please wait…' : sent ? 'Verify email' : 'Send verification code'}
          </button>
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => {
              toggle(!sent)
              fail('')
              show('')
            }}
          >
            {sent ? 'Use another address' : 'Enter an existing verification code'}
          </button>
        </form>
      )}
    </section>
  )
}
export function Security() {
  const [rev, update] = useState(0),
    [error, fail] = useState(''),
    [qr, set] = useState(''),
    [token, display] = useState(''),
    [role, choose] = useState('Member'),
    [user, select] = useState(''),
    [rights, grant] = useState([]),
    [busy, wait] = useState(false)
  const { data: d, error: issue } = useData('security', rev)
  if (!d) return <Notice>{issue || 'Loading…'}</Notice>
  async function run(b) {
    wait(true)
    fail('')
    display('')
    try {
      const result = await api('security', b)
      if (result.logout) return location.replace('/login.html')
      set(result.qr || '')
      display(result.token || '')
      update((n) => n + 1)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  function submit(e) {
    e.preventDefault()
    const b = Object.fromEntries(new FormData(e.currentTarget))
    run({ ...b, action: e.nativeEvent.submitter.value, rights })
  }
  return (
    <>
      <h2>Login & security</h2>
      <RecoveryEmail data={d} refresh={() => update((n) => n + 1)} />
      <Notice error>{error}</Notice>
      <form
        className="panel stack"
        onSubmit={async (e) => {
          e.preventDefault()
          wait(true)
          try {
            await api('password', Object.fromEntries(new FormData(e.currentTarget)))
            location.replace('/login.html')
          } catch (err) {
            fail(err.message)
          } finally {
            wait(false)
          }
        }}
      >
        <h3>Change password</h3>
        <Secret name="current" label="Current password" login />
        <Secret name="password" label="New password (12+ characters)" />
        <button className="btn primary" disabled={busy}>
          Update and sign out
        </button>
      </form>
      <form className="panel stack" onSubmit={submit}>
        <h3>Authenticator · {d.enabled ? 'On' : 'Off'}</h3>
        <Secret name="current" label="Confirm password" login />
        {qr && (
          <>
            <p>Scan with your authenticator. Save the account before signing out.</p>
            <img src={qr} alt="Authenticator QR" width="210" />
          </>
        )}
        {(d.enabled || qr) && (
          <label>
            Six-digit code
            <input name="code" inputMode="numeric" required />
          </label>
        )}
        <button
          className="btn primary"
          disabled={busy}
          value={d.enabled ? 'disable' : qr ? 'enable' : 'setup'}
        >
          {d.enabled
            ? 'Disable two-factor authentication'
            : qr
              ? 'Activate and sign out'
              : 'Set up two-factor authentication'}
        </button>
      </form>
      {d.roles && (
        <form className="panel stack" onSubmit={submit}>
          <h3>Member access & recovery</h3>
          {d.requests.map((r) => (
            <p key={r._id}>Recovery requested · {r._id}</p>
          ))}
          <label>
            Verified account
            <select
              name="name"
              value={user}
              required
              onChange={(e) => {
                const m = d.members.find((m) => m._id === e.target.value)
                select(e.target.value)
                choose(m?.position || 'Member')
                grant(m?.rights || [])
                display('')
              }}
            >
              <option value="">Choose active member</option>
              {d.members
                .filter((m) => m.active)
                .map((m) => (
                  <option value={m._id} key={m._id}>
                    {m.fullName} · {m._id}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Role
            <select
              name="position"
              value={role}
              onChange={(e) => {
                choose(e.target.value)
                grant(d.roles[e.target.value])
              }}
            >
              {Object.keys(d.roles).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <div className="vfields">
            {d.grants.map((k) => (
              <label key={k} className="check-row">
                <input
                  type="checkbox"
                  checked={rights.includes(k)}
                  onChange={(e) => grant(e.target.checked ? [...rights, k] : rights.filter((x) => x !== k))}
                />
                {k}
              </label>
            ))}
          </div>
          <Secret name="current" label="Administrator password" login />
          <button value="role" disabled={busy} className="btn primary">
            Save permissions and sign member out
          </button>
          <p>Check identity first. Send a reset code privately. Never send a password.</p>
          <button value="reset" className="btn outline" disabled={busy}>
            Generate 15-minute reset code
          </button>
          {token && <strong>{token}</strong>}
        </form>
      )}
      <h3>Active devices</h3>
      {d.devices.map((s) => (
        <div className="panel" key={s.id}>
          {s.current ? 'Current · ' : ''}
          {s.device}
          <p>{new Date(s.at).toLocaleString()}</p>
          {!s.current && (
            <button className="link" onClick={() => run({ action: 'revoke', id: s.id })}>
              Sign out device
            </button>
          )}
        </div>
      ))}
      <h3>Recent logins</h3>
      {d.history.map((r) => (
        <p key={r._id}>
          {new Date(r.at).toLocaleString()} · {r.status === 200 ? 'Success' : 'Failed'} · {r.device}
        </p>
      ))}
    </>
  )
}
export function Recovery({ enabled }) {
  const [method, choose] = useState(enabled ? 'email-reset' : 'recover')
  const [redeem, switchTo] = useState(false),
    [busy, wait] = useState(false),
    [msg, set] = useState(''),
    [err, fail] = useState('')
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget,
      body = Object.fromEntries(new FormData(form))
    wait(true)
    fail('')
    set('')
    try {
      if (redeem && body.password !== body.confirm)
        throw Error(t('Passwords do not match.', 'पासवर्ड मेल नहीं खाते।'))
      delete body.confirm
      await api(redeem ? 'redeem' : method, body)
      if (redeem) {
        form.reset()
        set(t('Password changed. Sign in above.', 'पासवर्ड बदल गया। ऊपर लॉग इन करें।'))
      } else if (method === 'email-reset')
        set(
          t(
            'If a verified address is linked, check your inbox and spam for a 15-minute code. You can also ask the committee.',
            'सत्यापित ईमेल जुड़ा हो तो इनबॉक्स और स्पैम देखें। कोड 15 मिनट चलेगा।'
          )
        )
      else
        set(
          t(
            'Ask the committee to verify your identity and issue a private reset code. Admins use the server reset command.',
            'पहचान की पुष्टि और रीसेट कोड के लिए समिति से मिलें। एडमिन सर्वर रीसेट का उपयोग करें।'
          )
        )
      switchTo(!redeem)
    } catch (error) {
      fail(error.message)
    } finally {
      wait(false)
    }
  }
  return (
    <details className="recovery">
      <summary>{t('Forgot password?', 'पासवर्ड भूल गए?')}</summary>
      <form className="stack" onSubmit={submit}>
        {enabled && !redeem && (
          <label>
            Recovery method
            <select value={method} onChange={(e) => choose(e.target.value)}>
              <option value="email-reset">Verified email</option>
              <option value="recover">Committee verification</option>
            </select>
          </label>
        )}
        <label>
          {t('Mobile number or username', 'मोबाइल नंबर या यूज़रनेम')}
          <input name="name" required maxLength={40} autoComplete="username" />
        </label>
        {redeem && (
          <>
            <label>
              {t('Reset code', 'रीसेट कोड')}
              <input required name="token" autoComplete="one-time-code" maxLength={100} />
            </label>
            <Secret
              label={t('New password (12+ characters)', 'नया पासवर्ड (12 या अधिक अक्षर)')}
              name="password"
            />
            <Secret label={t('Confirm password', 'पासवर्ड दोहराएँ')} name="confirm" />
          </>
        )}
        <Notice error>{err}</Notice>
        <Notice>{msg}</Notice>
        <button className="btn primary" disabled={busy}>
          {redeem ? t('Change password', 'पासवर्ड बदलें') : t('Request reset code', 'रीसेट कोड माँगें')}
        </button>
        <button
          className="link"
          type="button"
          disabled={busy}
          onClick={() => {
            set('')
            fail('')
            switchTo(!redeem)
          }}
        >
          {redeem ? t('Back', 'वापस') : t('I have a reset code', 'मेरे पास कोड है')}
        </button>
        <a href="/contact.html">{t('Contact us', 'संपर्क करें')} →</a>
      </form>
    </details>
  )
}
