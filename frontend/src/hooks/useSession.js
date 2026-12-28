import { useEffect } from 'react'

export function useSession(user) {
  const privileged = user?.role === 'admin' || !!user?.rights?.length
  const name = user?.name
  useEffect(() => {
    if (!name) return
    let active = true,
      lastInput = Date.now(),
      lastSent = 0,
      busy = false
    const input = (e) => {
      if (e.isTrusted) lastInput = Date.now()
    }
    const leave = () => {
      if (active) {
        active = false
        document.body.hidden = true
        location.replace('/login.html')
      }
    }
    const storage = (e) => {
      if (e.key === 'sjm-signout') leave()
    }
    const check = async (force = false) => {
      if (!active || busy || document.hidden) return
      const touch = privileged && lastInput > lastSent
      if (!force && !touch && (!privileged || Date.now() - lastInput < 1800000)) return
      busy = true
      const sent = lastInput
      try {
        const res = await fetch('/api/session', {
          cache: 'no-store',
          headers: touch ? { 'X-SJM-Active': '1' } : {},
        })
        if (res.status === 401 || (res.ok && (await res.json()).name !== name)) leave()
        else if (res.ok && touch) lastSent = sent
      } catch {
        /* Do not discard form input during a connection outage. */
      } finally {
        busy = false
      }
    }
    const visible = () => check(true)
    const restore = (e) => {
      if (e.persisted) location.reload()
    }
    window.addEventListener('storage', storage)
    window.addEventListener('pageshow', restore)
    document.addEventListener('visibilitychange', visible)
    for (const event of ['pointerdown', 'keydown', 'wheel'])
      window.addEventListener(event, input, { passive: true })
    const timer = privileged ? setInterval(() => check(), 65000) : null
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('storage', storage)
      window.removeEventListener('pageshow', restore)
      document.removeEventListener('visibilitychange', visible)
      for (const event of ['pointerdown', 'keydown', 'wheel']) window.removeEventListener(event, input)
    }
  }, [name, privileged])
}
