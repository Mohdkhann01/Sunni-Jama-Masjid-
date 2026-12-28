// Original prayers, not scripture quotations. The rotation stores no recipient data.
export const prayers = [
  'Allah aapke ghar mein sukoon aur aapke rizq mein barkat ata farmaye.',
  'Allah aapko aur aapke apnon ko sehat aur salaamati de.',
  'Allah hamari namazein qubool farmaye aur hamein neki ki taufeeq de.',
  'Allah aapki har jaiz dua qubool farmaye aur mushkilein aasaan kare.',
  'Allah hamare dilon mein ek doosre ke liye mohabbat aur rehmat paida farmaye.',
  'Allah hamari aulaad ko ilm, adab aur nek akhlaaq se nawaze.',
  'Allah aapke waqt aur mehnat mein barkat ata farmaye.',
  'Allah hamein zarooratmandon ka sahara banne ki taufeeq de.',
  'Allah aapke dil ko itminaan aur zindagi ko khair se bhar de.',
  'Allah hamein apne walidain ki khidmat aur unki qadr karne ki taufeeq de.',
  'Allah hamari basti ko aman, ittihad aur khushhaali ata farmaye.',
  'Allah hamein har haal mein sabr aur shukr ki taufeeq de.',
  'Allah hamein amanat aur imandaari ke saath kaam karne ki taufeeq de.',
  'Allah aapke liye khair ke darwaze khol de aur aapki hifazat farmaye.',
  'Allah hamare bachchon ke liye taleem ka raasta aasaan farmaye.',
  'Allah hamari khataon ko maaf farmaye aur hamein seedhi raah par chalaye.',
]
const key = 'sjm-dua-rotation'
let memory
export function nextDua(storage) {
  let state = memory
  try {
    state = JSON.parse(storage.getItem(key)) || memory
  } catch {}
  let pool = state?.pool
  if (!Array.isArray(pool) || !pool.length || pool.some((i) => !Number.isInteger(i) || !prayers[i])) {
    pool = prayers.map((_, i) => i)
  }
  const choices = pool.filter((i) => i !== state?.last)
  const index = choices.length
    ? choices[Math.floor(Math.random() * choices.length)]
    : (state.last + 1) % prayers.length
  memory = { last: index, pool: pool.filter((i) => i !== index) }
  try {
    storage.setItem(key, JSON.stringify(memory))
  } catch {}
  return prayers[index] + ' Aameen.'
}
export function withDua(details, storage) {
  return ['Assalamu alaikum wa rahmatullah!', details, nextDua(storage)].join('\n\n')
}
export function openChat(phone, message) {
  if (!/^[6-9]\d{9}$/.test(phone)) return
  window.open(
    'https://wa.me/91' + phone + '?text=' + encodeURIComponent(withDua(message, localStorage)),
    '_blank',
    'noopener,noreferrer'
  )
}
