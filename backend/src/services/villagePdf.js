import PDFDocument from 'pdfkit'
import { toBytes } from 'pdfkit/output'
import { fonts } from './receipt.js'
import { settings } from '../db/connection.js'
import { balances } from '../routes/community.js'
import { check } from '../domain/accounts.js'
const money = (n) => '₹' + (n / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })
export async function villagePdf(db, req, res, c) {
  const { fund, id, period } = req.query
  const org = await settings(db)
  const isSheet = !id
  let r
  if (isSheet) {
    check(c.manage, 'Fund manager only.', 403)
    check(typeof period === 'string' && /^20\d\d-(0[1-9]|1[012])$/.test(period))
  } else {
    check(c.member && typeof id === 'string', 'Members only.', 403)
    r = await db.collection('village').findOne({ _id: id, fund, kind: { $in: ['meeting', 'committee'] } })
    check(r, 'Not found', 404)
  }
  const card = r?.kind === 'committee',
    title = card ? 'Committee membership' : r ? 'Meeting minutes' : 'Household collections'
  const doc = new PDFDocument({
    size: card ? [420, 258] : 'A4',
    margin: card ? 22 : 40,
    font: null,
    info: { Title: title },
  })
  const bytes = toBytes(doc)
  for (const [name, path] of Object.entries(fonts)) doc.registerFont(name, path)
  const face = (x) => (/[\u0900-\u097f]/.test(x) ? 'hi' : /[\u0600-\u06ff]/.test(x) ? 'ur' : 'regular')
  const header = () => {
    doc.rect(0, 0, doc.page.width, 80).fill('#064638')
    const name = org[fund]
    doc
      .fillColor('white')
      .font(face(name))
      .fontSize(15)
      .text(name, 24, 14, { width: doc.page.width - 48, lineBreak: false, ellipsis: true })
    doc
      .font('bold')
      .fontSize(11)
      .text(title + (isSheet ? '  /  ' + period : ''), 24, 46)
    doc.fillColor('#163d35').font('regular')
  }
  header()
  if (card) {
    if (r.photo) {
      try {
        doc.image(Buffer.from(r.photo.split(',')[1], 'base64'), 24, 99, { fit: [78, 104] })
      } catch {
        doc.text('No photo', 24, 102)
      }
    }
    const x = r.photo ? 118 : 24
    doc
      .font(face(r.name))
      .fontSize(13)
      .text(r.name, x, 101, { width: 390 - x, height: 40, ellipsis: true })
    doc
      .font('bold')
      .fontSize(11)
      .text(r.designation + ' · ' + (r.active ? 'Active record' : 'Inactive'), x, 150)
    doc
      .font('regular')
      .fontSize(10)
      .text(r.start + '  —  ' + r.end, x, 173)
    doc.text('ID  ' + id.slice(0, 8).toUpperCase(), x, 195)
  } else if (r) {
    doc.font(face(r.name)).fontSize(16).text(r.name, 40, 101)
    doc
      .font('regular')
      .fontSize(11)
      .text(r.date + '  ·  ' + r.time)
    for (const [k, label] of Object.entries({
      agenda: 'Agenda',
      attendance: 'Present',
      minutes: 'Minutes',
      decisions: 'Resolutions',
    })) {
      doc
        .moveDown()
        .font('bold')
        .text(label)
        .font(face(r[k] || ''))
        .text(r[k] || '—', { lineGap: 3 })
    }
  } else {
    const bills = await balances(
      db,
      await db
        .collection('dues')
        .find({ fund, month: { $lte: period } })
        .toArray()
    )
    const homes = await db.collection('houses').find({}).sort({ label: 1 }).toArray()
    const sum = [0, 0, 0, 0]
    let y = 96
    const line = (name, values, bold = false) => {
      if (y > 760) {
        doc.addPage()
        header()
        y = 96
        line('House', ['Billed', 'Paid', 'Prior due', 'Total due'], true)
      }
      doc
        .fontSize(9)
        .font(bold ? 'bold' : face(name))
        .text(name, 32, y, { width: 170, height: 28, ellipsis: true })
      values.forEach((x, i) =>
        doc
          .font(bold ? 'bold' : 'regular')
          .text(x, 202 + i * 90, y, { width: 89, align: 'right', height: 26 })
      )
      doc
        .moveTo(32, y + 29)
        .lineTo(563, y + 29)
        .strokeColor('#c9e3d9')
        .stroke()
      y += 33
    }
    line('House', ['Billed', 'Paid', 'Prior due', 'Total due'], true)
    for (const h of homes) {
      const list = bills.filter((x) => x.owner === h.owner),
        b = list.find((x) => x.month === period)
      const prior = list.filter((x) => x.month < period).reduce((a, x) => a + x.outstanding, 0)
      const values = [b?.amount || 0, b?.paid || 0, prior, prior + (b?.outstanding || 0)]
      values.forEach((n, i) => (sum[i] += n))
      line(h.label, values.map(money))
    }
    line('Total', sum.map(money), true)
  }
  doc.end()
  res
    .type('application/pdf')
    .attachment('SJM-' + (isSheet ? period : id) + '.pdf')
    .send(Buffer.from(await bytes))
}
