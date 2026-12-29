import { t } from '@/utils/display.js'
import { Mail, Users, KeyRound, CheckCircle2, ArrowLeft } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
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
  useEffect(() => {
    if (!token) return
    const timer = setTimeout(() => display(''), 900000)
    return () => clearTimeout(timer)
  }, [token])
  useEffect(() => {
    if (d && location.hash === '#requests')
      document.getElementById('requests')?.scrollIntoView({ block: 'center' })
  }, [!!d])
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
    if (busy || !e.nativeEvent.submitter) return
    const action = e.nativeEvent.submitter.value
    if (
      action === 'reset' &&
      !confirm('Have you verified the identity of ' + b.name + '? This replaces their previous reset code.')
    )
      return
    e.currentTarget.elements.namedItem('current').value = ''
    run({ ...b, action, rights })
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
            <button
              type="button"
              className="btn outline"
              key={r._id}
              disabled={busy}
              onClick={() => {
                const m = d.members.find((m) => m.active && m._id === r._id)
                if (!m) return fail('Check whether this account is active.')
                select(m._id)
                choose(m.position || 'Member')
                grant(m.rights || [])
                display('')
                fail('')
              }}
            >
              Select · {r._id} · {new Date(r.requested).toLocaleString('en-IN')}
            </button>
          ))}
          <label>
            Verified account
            <select
              name="name"
              value={user}
              disabled={busy}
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
          {token && (
            <div role="status" className="stack-sm">
              <strong>Private code · {user}</strong>
              <code dir="ltr" style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>
                {token}
              </code>
              <button type="button" onClick={() => display('')}>
                Hide code
              </button>
            </div>
          )}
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
export function Recovery({ enabled, name, remember, back }) {
  const [method, choose] = useState(enabled ? 'email-reset' : 'recover')
  const [step, go] = useState(1),
    [busy, wait] = useState(false),
    [err, fail] = useState(''),
    [message, say] = useState(''),
    [seconds, tick] = useState(0)
  const title = useRef(null)
  useEffect(() => {
    title.current?.focus()
  }, [step])
  useEffect(() => {
    if (!seconds) return
    const timer = setTimeout(() => tick((n) => Math.max(0, n - 1)), 1000)
    return () => clearTimeout(timer)
  }, [seconds])
  const email = method === 'email-reset'
  async function send() {
    if (busy || seconds) return
    wait(true)
    fail('')
    say('')
    try {
      await api(method, { name: name.trim() })
      say(
        email
          ? t(
              'If this account has a verified email, check your inbox and spam. The code expires in 15 minutes.',
              'सत्यापित ईमेल जुड़ा है तो इनबॉक्स और स्पैम देखें। कोड 15 मिनट तक मान्य है।'
            )
          : t(
              'Contact the committee to verify your identity. Use the private code within 15 minutes of issue.',
              'समिति से पहचान की पुष्टि करवाएँ। कोड मिलने के 15 मिनट के अंदर इसका उपयोग करें।'
            )
      )
      tick(60)
      go(2)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (step === 1) return send()
    const { token, password, confirm } = Object.fromEntries(new FormData(e.currentTarget))
    if (!/^[a-f0-9]{32}$/i.test(token.replace(/\s/g, '')))
      return fail(t('Paste the complete 32-character reset code.', 'पूरा 32 अक्षर का कोड डालें।'))
    if (password.trim().length < 12) return fail(t('Use at least 12 characters.', 'कम से कम 12 अक्षर डालें।'))
    if (password !== confirm) return fail(t('Passwords do not match.', 'पासवर्ड मेल नहीं खाते।'))
    wait(true)
    fail('')
    try {
      await api('redeem', { name: name.trim(), token: token.replace(/\s/g, ''), password })
      say('')
      go(3)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="reset-flow stack">
      <span className="auth-tag">
        {step === 3 ? <CheckCircle2 size={18} /> : <KeyRound size={18} />}
        {step === 3 ? t('Complete', 'पूरा हुआ') : t('Account recovery', 'खाता रिकवरी') + ' · ' + step + '/2'}
      </span>
      <h1 tabIndex={-1} ref={title}>
        {step === 1
          ? t('Forgot password?', 'पासवर्ड भूल गए?')
          : step === 2
            ? t('Set a new password', 'नया पासवर्ड बनाएँ')
            : t('Password changed', 'पासवर्ड बदल गया')}
      </h1>
      {step === 3 ? (
        <>
          <Notice positive>
            {t(
              'All sessions have ended. Sign in with your new password.',
              'सभी सत्र समाप्त हो गए। नए पासवर्ड से लॉग इन करें।'
            )}
          </Notice>
          <button onClick={back} className="btn primary">
            {t('Sign in', 'लॉग इन')}
          </button>
        </>
      ) : (
        <>
          <form className="stack" key={step} onSubmit={submit}>
            <label>
              {t('Mobile number or username', 'मोबाइल नंबर या यूज़रनेम')}
              <input
                name="name"
                required
                autoComplete="username"
                spellCheck={false}
                autoCapitalize="none"
                minLength={3}
                maxLength={40}
                value={name}
                readOnly={busy || !!message}
                onChange={(e) => remember(e.target.value)}
              />
            </label>
            {step === 1 ? (
              <>
                {enabled && (
                  <div className="reset-methods">
                    {[
                      ['email-reset', Mail, t('Verified email', 'सत्यापित ईमेल')],
                      ['recover', Users, t('Committee', 'समिति')],
                    ].map(([key, Icon, label]) => (
                      <button
                        type="button"
                        key={key}
                        disabled={busy}
                        aria-pressed={method === key}
                        onClick={() => {
                          choose(key)
                          fail('')
                          tick(0)
                        }}
                      >
                        <Icon size={18} />
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                <p>
                  {email
                    ? t(
                        'We’ll send a private code to the email verified in Login & security.',
                        'लॉग इन और सुरक्षा में सत्यापित ईमेल पर कोड भेजा जाएगा।'
                      )
                    : t(
                        'Members can ask the committee for a code after identity verification. Administrators need verified email or the server reset command.',
                        'सदस्य पहचान की पुष्टि के बाद समिति से कोड लें। एडमिन सत्यापित ईमेल या सर्वर रीसेट का उपयोग करें।'
                      )}
                </p>
              </>
            ) : (
              <>
                <Notice>{message}</Notice>
                <label>
                  {t('Reset code', 'रीसेट कोड')}
                  <input
                    type="text"
                    dir="ltr"
                    name="token"
                    autoComplete="one-time-code"
                    required
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={100}
                    placeholder={t('Paste your code', 'कोड पेस्ट करें')}
                  />
                </label>
                <Secret
                  name="password"
                  label={t('New password (12–128 characters)', 'नया पासवर्ड (12–128 अक्षर)')}
                />
                <Secret name="confirm" label={t('Confirm new password', 'पासवर्ड दोहराएँ')} />
              </>
            )}
            <Notice error>{err}</Notice>
            <button className="btn primary" disabled={busy || (step === 1 && seconds > 0)}>
              {busy
                ? t('Please wait…', 'कृपया प्रतीक्षा करें…')
                : step === 2
                  ? t('Change password', 'पासवर्ड बदलें')
                  : seconds
                    ? seconds + 's'
                    : email
                      ? t('Send reset code', 'कोड भेजें')
                      : t('Request committee help', 'समिति से मदद माँगें')}
            </button>
          </form>
          {step === 2 && email && message && (
            <button type="button" className="link" onClick={send} disabled={busy || seconds > 0}>
              {t('Resend email', 'फिर से भेजें')}
              {seconds ? ' · ' + seconds + 's' : ''}
            </button>
          )}
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => {
              go(step === 1 ? 2 : 1)
              fail('')
              say('')
            }}
          >
            {step === 1
              ? t('I have a reset code', 'मेरे पास कोड है')
              : t('Change account or method', 'खाता या तरीका बदलें')}
          </button>
          <button className="link reset-back" type="button" disabled={busy} onClick={back}>
            <ArrowLeft size={16} />
            {t('Back to sign in', 'लॉग इन पर वापस जाएँ')}
          </button>
        </>
      )}
    </section>
  )
}
