// Read the first worksheet locally. Only approved columns leave the browser.
export const columns = [
  'number',
  'head',
  'father',
  'mobile',
  'ward',
  'address',
  'members',
  'masjidRate',
  'madrasaRate',
]
function csv(text) {
  const rows = [],
    row = []
  let cell = '',
    quote = false
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i] ?? '\n'
    if (ch === '"') {
      if (quote && text[i + 1] === '"') {
        cell += '"'
        i++
      } else quote = !quote
    } else if (!quote && [',', '\n', '\r'].includes(ch)) {
      row.push(cell)
      cell = ''
      if (ch !== ',') {
        if (row.some(Boolean)) rows.push([...row])
        row.length = 0
      }
    } else cell += ch
  }
  if (quote) throw Error('Check CSV quotes.')
  return rows
}
async function sheet(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()),
    v = new DataView(bytes.buffer)
  const u = (i) => v.getUint16(i, true),
    n = (i) => v.getUint32(i, true),
    decode = (x) => new TextDecoder().decode(x)
  let e = bytes.length - 22
  while (e >= 0 && n(e) !== 0x06054b50) e--
  if (e < 0) throw Error('Invalid Excel file')
  const parts = {}
  for (let i = n(e + 16); i < e && n(i) === 0x02014b50; i += 46 + u(i + 28) + u(i + 30) + u(i + 32)) {
    const key = decode(bytes.slice(i + 46, i + 46 + u(i + 28)))
    if (!['xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml'].includes(key)) continue
    const j = n(i + 42),
      start = j + 30 + u(j + 26) + u(j + 28)
    let block = bytes.subarray(start, start + n(i + 20))
    if (u(i + 10) === 8) {
      const reader = new Blob([block])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'))
        .getReader()
      const chunks = []
      let size = 0
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        size += value.length
        if (size > 4000000) {
          await reader.cancel()
          throw Error('Worksheet too large')
        }
        chunks.push(value)
      }
      block = new Uint8Array(await new Blob(chunks).arrayBuffer())
    }
    const xml = decode(block)
    if (/<!DOCTYPE/i.test(xml)) throw Error('Unsupported workbook')
    parts[key] = new DOMParser().parseFromString(xml, 'application/xml')
  }
  const strings = Array.from(
    parts['xl/sharedStrings.xml']?.querySelectorAll('si') || [],
    (x) => x.textContent
  )
  const rows = parts['xl/worksheets/sheet1.xml']?.querySelectorAll('row')
  if (!rows?.length) throw Error('Use Sheet1 or save as CSV.')
  return Array.from(rows, (row) => {
    const values = []
    for (const cell of row.querySelectorAll('c')) {
      const col = cell.getAttribute('r')?.match(/^([A-Z])\d+$/)?.[1]
      if (!col) continue
      if (cell.querySelector('f')) throw Error('Use values instead of formulas.')
      const val = cell.querySelector('v,is')?.textContent || ''
      values[col.charCodeAt(0) - 65] = cell.getAttribute('t') === 's' ? strings[Number(val)] : val
    }
    return values
  }).filter((r) => r.some(Boolean))
}
export async function importHomes(file) {
  if (!file || file.size > 2000000) throw Error('Select a CSV or XLSX up to 2 MB.')
  const [head, ...rows] = /\.xlsx$/i.test(file.name)
    ? await sheet(file)
    : csv((await file.text()).replace(/^\uFEFF/, ''))
  if (!head?.includes('number') || !head.includes('head') || rows.length > 500 || !rows.length)
    throw Error('Use the template with 1–500 records.')
  return rows.map((row) =>
    Object.fromEntries(columns.map((k) => [k, String(row[head.indexOf(k)] || '').trim()]))
  )
}
