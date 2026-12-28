import { t } from '../utils/display.js'
export async function review(path, body) {
  const secure =
    /^(settings|users|entries\/.+\/void|confirmations\/.+)$/.test(path) ||
    (path === 'record' && (['archive', 'restore'].includes(body.action) || body.kind === 'gateway')) ||
    (path === 'aid' && body.action === 'pay') ||
    (path === 'rentals' && body.action === 'cancel')
  if (
    !secure &&
    path !== 'entries' &&
    !(path === 'rentals' && ['pay', 'issue', 'collect'].includes(body.action))
  )
    return body
  const dlg = document.createElement('dialog')
  dlg.className = 'previewbox'
  const add = (root, tag, value = '') => {
    const el = document.createElement(tag)
    el.textContent = value
    root.append(el)
    return el
  }
  const form = add(dlg, 'form')
  form.className = 'stack'
  const title = add(
    form,
    'h2',
    secure ? t('Confirm changes', 'बदलाव की पुष्टि करें') : t('Receipt preview', 'रसीद का पूर्वावलोकन')
  )
  dlg.setAttribute('aria-label', title.textContent)
  add(
    form,
    'strong',
    [path.split('/')[0], body.action, body.kind, body.type, body.fund].filter(Boolean).join(' · ')
  )
  for (const key of ['name', 'party', 'purpose', 'amount', 'when', 'mode', 'ref', 'reason']) {
    const value = body[key]
    if (value) add(form, 'div', key === 'amount' ? '₹' + value : String(value))
  }
  let field
  if (secure) {
    const label = add(form, 'label', t('Current password', 'वर्तमान पासवर्ड'))
    field = add(label, 'input')
    field.type = 'password'
    field.required = true
    field.autocomplete = 'current-password'
  }
  const buttons = add(form, 'div')
  buttons.className = 'controls'
  const cancel = add(buttons, 'button', t('Back', 'वापस'))
  cancel.type = 'button'
  cancel.className = 'btn outline'
  const ok = add(buttons, 'button', t('Confirm', 'पुष्टि करें'))
  ok.className = 'btn primary'
  document.body.append(dlg)
  try {
    const accepted = await new Promise((resolve) => {
      dlg.oncancel = () => resolve(false)
      cancel.onclick = () => resolve(false)
      form.onsubmit = (e) => {
        e.preventDefault()
        resolve(true)
      }
      dlg.showModal()
    })
    if (!accepted) throw new Error(t('No changes saved.', 'बदलाव सहेजे नहीं गए।'))
    return secure ? { ...body, _confirm: field.value } : body
  } finally {
    dlg.close()
    dlg.remove()
  }
}
export function toast(message, error = false) {
  const el = document.createElement('div')
  el.className = 'sjm-toast' + (error ? ' danger' : '')
  el.setAttribute('role', error ? 'alert' : 'status')
  el.textContent = message
  const host = document.querySelector('dialog[open]') || document.body
  host.querySelector('.sjm-toast')?.remove()
  host.append(el)
  setTimeout(() => el.remove(), 3500)
}
