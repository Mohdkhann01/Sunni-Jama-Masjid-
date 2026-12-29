import { t } from '../utils/display.js'
export async function review(path, body, context) {
  const payment = context && /^confirmations\/.+$/.test(path)
  const accepting = body?.decision === 'confirm'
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
    payment
      ? accepting
        ? t('Verify payment', 'भुगतान जाँचें')
        : t('Reject payment', 'भुगतान अस्वीकार करें')
      : secure
        ? t('Confirm changes', 'बदलाव की पुष्टि करें')
        : t('Receipt preview', 'रसीद का पूर्वावलोकन')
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
  let reason
  if (payment) {
    add(form, 'strong', context.amount + ' · ' + context.fund + ' · ' + context.mode)
    add(form, 'p', [context.party, context.label, context.ref, context.receiver].filter(Boolean).join(' · '))
    if (accepting) {
      const label = add(form, 'label')
      label.className = 'check-row'
      const checkbox = add(label, 'input')
      checkbox.type = 'checkbox'
      checkbox.required = true
      add(
        label,
        'span',
        t('I matched this payment against the bank or cash record.', 'मैंने बैंक या नकद रिकॉर्ड से भुगतान मिलाया है।')
      )
    } else {
      const label = add(form, 'label', t('Reason shown to the member', 'सदस्य को दिखने वाला कारण'))
      reason = add(label, 'textarea')
      reason.maxLength = 160
      reason.required = true
    }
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
  ok.className = payment && !accepting ? 'btn soft-red' : 'btn primary'
  if (payment)
    ok.textContent = accepting
      ? t('Confirm & issue receipt', 'पुष्टि और रसीद')
      : t('Reject payment', 'भुगतान अस्वीकार करें')
  document.body.append(dlg)
  try {
    const accepted = await new Promise((resolve) => {
      dlg.oncancel = () => resolve(false)
      cancel.onclick = () => resolve(false)
      form.onsubmit = (e) => {
        e.preventDefault()
        if (reason && !reason.value.trim()) {
          reason.focus()
          return
        }
        resolve(true)
      }
      dlg.showModal()
    })
    if (!accepted) throw new Error(t('No changes saved.', 'बदलाव सहेजे नहीं गए।'))
    return secure
      ? { ...body, ...(reason ? { reason: reason.value.trim() } : {}), _confirm: field.value }
      : body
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
