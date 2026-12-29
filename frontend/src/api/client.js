import { review, toast } from './dialog.js'
import { t } from '../utils/display.js'
export async function api(path, body, context) {
  if (body !== undefined) body = await review(path, body, context)
  const request = () => fetch('/api/' + path, { cache: 'no-store' })
  let response
  try {
    if (body === undefined) {
      response = await request().catch(() => null)
      if (!response || [502, 503, 504].includes(response.status)) {
        await new Promise((resolve) => setTimeout(resolve, 1100))
        response = await request()
      }
    } else
      response = await fetch('/api/' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-SJM': '1' },
        body: JSON.stringify(body),
      })
  } catch {
    throw new Error(
      body === undefined
        ? 'Unable to load data. Check your connection and try again.'
        : 'Connection interrupted. Check the latest status before submitting again.'
    )
  }
  if (
    response.ok &&
    (path.startsWith('export?') ||
      path.includes('/pdf') ||
      path.startsWith('report/csv?') ||
      path === 'payments/receipt')
  )
    return response.blob()
  const data = await response.json().catch(() => ({
    error:
      response.status === 413
        ? 'Upload too large. Choose a smaller image.'
        : response.status >= 500
          ? 'Server unavailable. Check your records before retrying.'
          : 'Unexpected response. Refresh the page.',
  }))
  if (body !== undefined && /^(settings|entries|users|record|rentals|aid|community)(\/|$)/.test(path)) {
    if (data.error || !response.ok) toast(data.error || t('Request failed', 'अनुरोध असफल'), true)
    else toast(t('Saved successfully', 'सहेजा गया'))
  }
  if (!response.ok || data.error)
    throw Object.assign(new Error(data.error || 'Request failed.'), { status: response.status })
  if (path === 'logout' || path === 'password' || data?.logout)
    localStorage.setItem('sjm-signout', String(Date.now()))
  return data
}
