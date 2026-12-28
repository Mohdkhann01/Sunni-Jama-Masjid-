import { useState } from 'react'
import { api } from '@/api/client.js'
import { useData } from '@/hooks/useData.js'
import { Notice, Secret } from '@/components/Controls.jsx'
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
      <EmailEnrollment />
      <Notice error>{error}</Notice>
      <form className="panel stack" onSubmit={async e=>{
        e.preventDefault()
        wait(true)
        try{
          await api('password',Object.fromEntries(new FormData(e.currentTarget)))
          location.replace('/login.html')
        }catch(err){fail(err.message)}finally{wait(false)}
      }}>
        <h3>Change password</h3>
        <Secret name="current" label="Current password" login />
        <Secret name="password" label="New password (12+ characters)" />
        <button className="btn primary" disabled={busy}>Update and sign out</button>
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
export function CommitteeRecovery() {
  const [msg, set] = useState('')
  async function submit(e) {
    e.preventDefault()
    const b = Object.fromEntries(new FormData(e.currentTarget))
    try {
      await api(b.token ? 'redeem' : 'recover', b)
      set(
        b.token
          ? 'Password changed. Sign in.'
          : 'Contact the committee to verify your account. Administrators use the server reset command.'
      )
    } catch (err) {
      set(err.message)
    }
  }
  return (
    <details>
      <summary>Forgot password?</summary>
      <form className="stack" onSubmit={submit}>
        <label>
          Account
          <input name="name" required />
        </label>
        <label>
          Reset code (leave blank to request)
          <input name="token" />
        </label>
        <label>
          New password (only with code)
          <input type="password" name="password" autoComplete="new-password" />
        </label>
        <button className="btn outline">Request / reset</button>
        <Notice>{msg}</Notice>
      </form>
    </details>
  )
}

export function EmailEnrollment() {
  const [msg,set] = useState(''), [sent,step] = useState(false), [busy,wait] = useState(false)
  async function submit(e) {
    e.preventDefault(); wait(true)
    try { await api(sent?'email/verify':'email/enroll',Object.fromEntries(new FormData(e.currentTarget))); set(sent?'Email verified. You can now recover your password.':'Check your email for the verification code.'); step(!sent) }
    catch(err){set(err.message)} finally{wait(false)}
  }
  return <form key={String(sent)} className="panel stack" onSubmit={submit}><h3>Recovery email</h3>{sent?<label>Verification code<input name="token" required maxLength={64}/></label>:<><label>Email<input name="email" type="email" required maxLength={254}/></label><Secret name="current" label="Current password" login /></>}<button className="btn primary" disabled={busy}>{sent?'Verify email':'Send verification code'}</button><Notice>{msg}</Notice></form>
}
export function Recovery() {
  const [msg,set] = useState(''), [sent,step] = useState(false), [busy,wait] = useState(false), [email,change] = useState('')
  async function submit(e){
    e.preventDefault(); wait(true)
    try { const b=Object.fromEntries(new FormData(e.currentTarget)); if(sent && b.password!==b.confirm) throw Error('Passwords do not match.'); delete b.confirm; await api(sent?'email/reset':'email/recover',b); set(sent?'Password changed. Sign in.':'If this email is verified, a reset code will be sent.'); step(!sent) } catch(err){set(err.message)} finally{wait(false)}
  }
  return <details><summary>Forgot password?</summary><form className="stack" onSubmit={submit}><label>Verified email<input type="email" name="email" required value={email} onChange={e=>change(e.target.value)}/></label>{sent&&<><label>Email reset code<input name="token" required maxLength={64}/></label><Secret name="password" label="New password"/><Secret name="confirm" label="Confirm password"/></>}<button className="btn outline" disabled={busy}>{sent?'Reset password':'Send reset code'}</button><Notice>{msg}</Notice></form><CommitteeRecovery/></details>
}
