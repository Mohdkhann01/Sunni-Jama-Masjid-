import { digest } from './auth.js'
export const SESSION_MS = 8 * 3600000
export const idleMs = (user) => user.role === 'admin' || user.rights?.length ? 30 * 60000 : 60 * 60000
export const deviceHash = (agent = '') => digest(agent)
export function sessionValid(session, user, agent, now = Date.now()) {
  if (!session || !user || session.deviceHash !== deviceHash(agent)) return false
  const created = +new Date(session.created), seen = +new Date(session.lastActive)
  return Number.isFinite(created) && Number.isFinite(seen) && created <= seen && seen <= now &&
    now - created < SESSION_MS && now - seen < idleMs(user) && +new Date(session.expireAt) > now
}
