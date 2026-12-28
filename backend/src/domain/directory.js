export const directoryDefaults = {
  street: '',
  district: 'Azamgarh',
  state: 'Uttar Pradesh',
  pin: '276138',
  coordinates: '',
  phone: '',
  whatsapp: '',
  email: '',
  hours: '',
  imam: '',
  committee: '',
  about: '',
  instagram: '',
  facebook: '',
  youtube: '',
  privacy: '',
  terms: '',
  refunds: '',
}
export function publicDirectory(value = {}) {
  return Object.fromEntries(
    Object.entries(directoryDefaults).map(([key, fallback]) => [
      key,
      typeof value?.[key] === 'string' ? value[key] : fallback,
    ])
  )
}
export function parseDirectory(value, clean, check) {
  check(value && typeof value === 'object' && !Array.isArray(value), 'Invalid public details.')
  const d = publicDirectory(value)
  for (const k of Object.keys(d)) {
    check(value[k] === undefined || typeof value[k] === 'string', 'Invalid ' + k)
    d[k] = clean(
      d[k],
      ['about', 'committee', 'privacy', 'terms', 'refunds'].includes(k) ? 1200 : 150,
      false,
      k
    )
  }
  for (const key of ['phone', 'whatsapp']) {
    if (!d[key]) continue
    const n = d[key].replace(/[ ()-]/g, '').replace(/^(?:\+91|91)(?=\d{10}$)/, '')
    check(
      (key === 'phone' ? /^[1-9]\d{9}$/ : /^[6-9]\d{9}$/).test(n),
      'Enter a 10-digit Indian ' + key + ' number.'
    )
    d[key] = n
  }
  check(!d.pin || /^[1-9]\d{5}$/.test(d.pin), 'Use a six-digit PIN code.')
  check(
    !d.email || /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(d.email),
    'Check the public email address.'
  )
  if (d.coordinates) {
    const pair = d.coordinates.split(',').map((s) => s.trim())
    check(
      pair.length === 2 &&
        pair.every((s) => /^-?\d{1,3}(?:\.\d+)?$/.test(s)) &&
        Math.abs(+pair[0]) <= 90 &&
        Math.abs(+pair[1]) <= 180,
      'Use latitude, longitude for the map pin.'
    )
    d.coordinates = pair.join(',')
  }
  for (const k of ['instagram', 'facebook', 'youtube']) {
    d[k] = d[k].replace(/^@/, '')
    check(!d[k] || /^[\w][\w.-]{0,79}$/.test(d[k]), 'Use only the ' + k + ' handle, without a URL.')
  }
  return d
}
