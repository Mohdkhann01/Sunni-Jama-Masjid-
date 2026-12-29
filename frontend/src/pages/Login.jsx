import { Recovery } from './Security.jsx'
import { page } from '@/utils/display.js'
import { useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { api } from '@/api/client.js'
import { t, titles, url } from '@/utils/display.js'
import { Notice, Secret } from '@/components/Controls.jsx'

export function Login({ data }) {
  const [recover, recovering] = useState(new URLSearchParams(location.search).has('reset'))
  const [identifier, remember] = useState('')
  const [signup, setSignup] = useState(false)
  const [busy, setBusy] = useState(false),
    [error, showError] = useState('')
  async function login(ev) {
    ev.preventDefault()
    if (busy) return
    setBusy(true)
    showError('')
    try {
      const fields = Object.fromEntries(new FormData(ev.currentTarget))
      if (signup && fields.password !== fields.confirm)
        throw Error(t('Passwords do not match.', 'पासवर्ड मेल नहीं खाते।'))
      delete fields.confirm
      const current = await api(signup ? 'register' : 'login', fields)
      try {
        sessionStorage.setItem(
          'welcome',
          JSON.stringify({ lastLogin: current.lastLogin, failed: current.failed, at: Date.now() })
        )
      } catch {}
      const dest = new URLSearchParams(location.search).get('next') || page
      if (['donate', 'pay', 'guide', 'tools', 'masjid', 'madrasa', 'reports'].includes(page)) {
        location.reload()
        return
      }
      location.replace(
        url(
          ['reports', 'pay', 'guide', 'donate', 'masjid', 'madrasa'].includes(dest)
            ? dest
            : current.role === 'admin'
              ? 'admin'
              : 'pay'
        )
      )
    } catch (err) {
      showError(err.message)
      setBusy(false)
    }
  }
  return (
    <main className="wrap login">
      <figure className="login-art">
        <img src="/assets/ruaza.webp" alt={data.org.masjid} />
        <figcaption>
          <strong>{data.org.masjid}</strong>
          {data.org.village}
        </figcaption>
      </figure>
      <div className="login-form">
        {recover && !data.user ? (
          <Recovery
            enabled={data.mailEnabled}
            name={identifier}
            remember={remember}
            back={() => {
              showError('')
              recovering(false)
              const u = new URL(location.href)
              u.searchParams.delete('reset')
              history.replaceState(null, '', u)
            }}
          />
        ) : (
          <>
            <span className="auth-tag">
              <LockKeyhole size={16} />
              {t('Member & admin access', 'सदस्य और व्यवस्थापक')}
            </span>
            <h1>{signup ? t('Create account', 'खाता बनाएँ') : t('Account login', 'खाता लॉग इन')}</h1>

            {!data.user && (
              <p>
                {signup
                  ? t(
                      'No OTP required. The committee will link your household after checking your details.',
                      'ओटीपी की ज़रूरत नहीं है। जानकारी जाँचकर समिति आपका घर जोड़ेगी।'
                    )
                  : t(
                      'Sign in with your mobile number or existing username.',
                      'मोबाइल नंबर या पुराने यूज़रनेम से लॉग इन करें।'
                    )}
              </p>
            )}
            {data.user ? (
              <a href={url(data.user.role === 'admin' ? 'admin' : 'pay')} className="btn primary">
                {data.user.role === 'admin' ? titles.admin : 'Pay dues'}
              </a>
            ) : (
              <form key={String(signup)} onSubmit={login} className="stack">
                {signup ? (
                  <>
                    <label>
                      {t('Full name', 'पूरा नाम')}
                      <input name="fullName" autoComplete="name" required maxLength={80} />
                    </label>
                    <label>
                      {t('Mobile number', 'मोबाइल नंबर')}
                      <input
                        name="phone"
                        type="tel"
                        inputMode="numeric"
                        pattern="[6-9][0-9]{9}"
                        placeholder={t('10 digits without +91', '10 अंक बिना +91')}
                        autoComplete="tel-national"
                        required
                        maxLength={10}
                      />
                    </label>
                    <Secret
                      label={t('Password (12+ characters)', 'पासवर्ड (कम से कम 12 अक्षर)')}
                      name="password"
                    />
                    <Secret label={t('Confirm password', 'पासवर्ड दोहराएँ')} name="confirm" />
                  </>
                ) : (
                  <>
                    <label>
                      {t('Mobile number or username', 'मोबाइल नंबर या यूज़रनेम')}
                      <input
                        autoCapitalize="none"
                        spellCheck={false}
                        name="name"
                        value={identifier}
                        onChange={(e) => remember(e.target.value)}
                        autoComplete="username"
                        minLength={3}
                        maxLength={40}
                        required
                      />
                    </label>
                    <Secret label={t('Password', 'पासवर्ड')} name="password" login />
                    <button
                      className="link recover-link"
                      type="button"
                      disabled={busy}
                      onClick={() => recovering(true)}
                    >
                      {t('Forgot password?', 'पासवर्ड भूल गए?')}
                    </button>
                    <details
                      className="auth-code"
                      open={error.toLowerCase().includes('authenticator') || undefined}
                    >
                      <summary>{t('Authenticator code (if enabled)', 'ऑथेंटिकेटर कोड (अगर चालू है)')}</summary>
                      <label>
                        {t('Six-digit code', 'छह अंकों का कोड')}
                        <input
                          pattern="[0-9]{6}"
                          placeholder="000000"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          name="code"
                        />
                      </label>
                    </details>
                  </>
                )}
                <Notice error>{error}</Notice>
                <button className="btn primary" disabled={busy}>
                  <LockKeyhole />
                  {busy
                    ? t('Please wait…', 'कृपया रुकें…')
                    : signup
                      ? t('Create account', 'खाता बनाएँ')
                      : t('Sign in', 'लॉग इन करें')}
                </button>
                <button
                  type="button"
                  className="btn outline"
                  disabled={busy}
                  onClick={() => {
                    showError('')
                    setSignup(!signup)
                  }}
                >
                  {signup
                    ? t('Already registered? Sign in', 'पहले से खाता है? लॉग इन करें')
                    : t('New user? Create account', 'नए सदस्य? खाता बनाएँ')}
                </button>
              </form>
            )}
          </>
        )}
        <div className="auth-links">
          <a className="link" href="/">
            {t('Back to Home', 'होम पर वापस जाएँ')}
          </a>
          <a href="/contact.html">{t('Contact us', 'संपर्क करें')}</a>
        </div>
      </div>
    </main>
  )
}
