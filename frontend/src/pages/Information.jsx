import { Brand } from '@/components/Brand.jsx'
import { useState, useEffect } from 'react'
import {
  ArrowUp,
  ArrowUpRight,
  Mail,
  Phone,
  MapPin,
  MessageCircle,
  Clock,
  ShieldCheck,
  X,
} from 'lucide-react'
import { t, page, defaults } from '@/utils/display.js'
import './information.css'
const tr = (en, hi, ur) => (document.documentElement.lang === 'ur' ? ur : t(en, hi))
const titles = {
  about: tr('About us', 'हमारे बारे में', 'ہمارے بارے میں'),
  contact: tr('Contact us', 'संपर्क करें', 'رابطہ کریں'),
  privacy: tr('Privacy policy', 'गोपनीयता नीति', 'رازداری'),
  terms: tr('Terms & conditions', 'नियम और शर्तें', 'شرائط'),
  refunds: tr('Donations & refunds', 'दान और रिफ़ंड', 'عطیات اور رقم کی واپسی'),
}
export const publicPages = Object.keys(titles)
const intro = tr(
  'A place for prayer, learning and service in our village.',
  'हमारे गाँव में इबादत, तालीम और खिदमत का केंद्र।',
  'ہمارے گاؤں میں عبادت، تعلیم اور خدمت کا مرکز۔'
)
const committee = tr('Management committee', 'प्रबंधन समिति', 'انتظامیہ')
const directions = tr('Get directions', 'रास्ता देखें', 'راستہ دیکھیں')
function contacts(org) {
  const d = org.directory || {}
  const address = [d.street, org.village, d.district, [d.state, d.pin].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ')
  const map =
    'https://www.google.com/maps/dir/?api=1&destination=' +
    encodeURIComponent(d.coordinates || [org.masjid, address, 'India'].join(', '))
  return { d, address, map }
}
function ContactLinks({ org }) {
  const { d, address, map } = contacts(org)
  return (
    <div className="contact-list">
      <div>
        <MapPin />
        {address}
      </div>
      {d.hours && (
        <div>
          <Clock />
          {d.hours}
        </div>
      )}
      {d.phone && (
        <a href={'tel:+91' + d.phone}>
          <Phone />
          +91 {d.phone}
        </a>
      )}
      {d.whatsapp && (
        <a href={'https://wa.me/91' + d.whatsapp} target="_blank" rel="noopener noreferrer">
          <MessageCircle />
          WhatsApp · +91 {d.whatsapp}
        </a>
      )}
      {d.email && (
        <a href={'mailto:' + d.email}>
          <Mail />
          {d.email}
        </a>
      )}
      <a href={map} target="_blank" rel="noopener noreferrer">
        {directions}
        <ArrowUpRight />
      </a>
      <div className="social">
        {[
          ['instagram', 'Instagram', 'www.instagram.com/'],
          ['facebook', 'Facebook', 'www.facebook.com/'],
          ['youtube', 'YouTube', 'www.youtube.com/@'],
        ].map(
          ([k, label, base]) =>
            d[k] && (
              <a
                key={k}
                href={'https://' + base + encodeURIComponent(d[k])}
                target="_blank"
                rel="noopener noreferrer"
              >
                {label}
              </a>
            )
        )}
      </div>
    </div>
  )
}
export function Footer({ data }) {
  const org = data?.org || defaults,
    user = data?.user
  return (
    <footer className="community-foot">
      <div className="wrap">
        <div className="foot-grid">
          <div className="foot-intro">
            <Brand org={org} />
            <p>{org.directory?.about || intro}</p>
            <a href="/about.html#committee">
              {committee}
              <ArrowUpRight size={16} />
            </a>
          </div>
          <div>
            <h3>{tr('Quick links', 'मुख्य लिंक', 'اہم روابط')}</h3>
            <a href="/">{t('Home', 'होम')}</a>
            <a href="/about.html">{titles.about}</a>
            <a href="/guide.html">{t('Namaz & Zakat', 'नमाज़ और ज़कात')}</a>
            <a href="/reports.html">{t('Reports', 'रिपोर्ट')}</a>
            <a href={user ? (user.role === 'admin' ? '/admin.html' : '/tools.html') : '/login.html'}>
              {user
                ? user.role === 'admin'
                  ? t('Dashboard', 'डैशबोर्ड')
                  : t('Account', 'खाता')
                : t('Login', 'लॉग इन')}
            </a>
          </div>
          <div>
            <h3>{t('Services', 'सेवाएँ')}</h3>
            <a href="/donate.html">{t('Donate', 'दान')}</a>
            <a href="/pay.html#bills">{t('House dues', 'घर का बकाया')}</a>
            <a href="/pay.html#rent">{t('Pay rent', 'किराया दें')}</a>
            <a href="/verify.html">{t('Verify receipt', 'रसीद जाँचें')}</a>
            {user && (
              <a href="/tools.html?tab=security">
                {tr('Login & security', 'लॉग इन और सुरक्षा', 'لاگ ان اور تحفظ')}
              </a>
            )}
          </div>
          <div className="foot-contact">
            <h3>
              <a href="/contact.html">
                {titles.contact}
                <ArrowUpRight size={17} />
              </a>
            </h3>
            <ContactLinks org={org} />
          </div>
        </div>
        <div className="foot-policy">
          {['privacy', 'terms', 'refunds'].map((k) => (
            <a key={k} href={'/' + k + '.html'}>
              {titles[k]}
            </a>
          ))}
          <button
            type="button"
            onClick={() =>
              window.scrollTo({
                top: 0,
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                  ? 'instant'
                  : 'smooth',
              })
            }
          >
            <ArrowUp size={17} />
            {tr('Back to top', 'ऊपर जाएँ', 'اوپر جائیں')}
          </button>
        </div>
        <div className="foot-credit">
          <span>
            © {new Date().getFullYear()} {org.masjid}
          </span>
          <span>
            Designed &amp; Developed by <b>Mohammad Khan</b>
          </span>
        </div>
      </div>
    </footer>
  )
}
const policies = {
  privacy: [
    tr(
      'We use account details to manage sign-in, household links, dues, payments and receipts. Login history includes the time and device.',
      'खाते का विवरण लॉग इन, घर के बकाया, भुगतान और रसीदों के लिए इस्तेमाल होता है। लॉग इन का समय और डिवाइस भी दर्ज होता है।',
      'کھاتے کی معلومات واجبات، ادائیگی اور رسید کے لیے استعمال ہوتی ہیں۔ لاگ ان کا وقت اور آلہ بھی درج ہوتا ہے۔'
    ),
    tr(
      'Anyone with an exact receipt ID can check the name, date and amount. Personal phone numbers are hidden on public copies. Public lists may show names according to committee settings.',
      'रसीद आईडी से कोई भी नाम, तारीख और रकम देख सकता है। सार्वजनिक प्रति में निजी नंबर छिपे रहते हैं। समिति की सेटिंग के अनुसार सूची में नाम दिख सकते हैं।',
      'رسید آئی ڈی سے نام، تاریخ اور رقم دیکھی جا سکتی ہے۔ عوامی نقل میں ذاتی فون نمبر مخفی رہتا ہے۔ کمیٹی کی ترتیب کے مطابق فہرستوں میں نام نظر آ سکتے ہیں۔'
    ),
  ],
  terms: [
    tr(
      'Use your own account. Keep your password, reset codes and authenticator codes private. Contact the committee if a linked household or bill is incorrect.',
      'अपना खाता ही इस्तेमाल करें। पासवर्ड और कोड गुप्त रखें। गलत घर या बिल दिखे तो समिति से संपर्क करें।',
      'اپنا کھاتہ استعمال کریں۔ پاس ورڈ اور کوڈ خفیہ رکھیں۔ غلط گھر یا بل کی صورت میں کمیٹی سے رابطہ کریں۔'
    ),
    tr(
      'Check the fund, bill and amount before paying. A donation does not settle a household bill or rental charge.',
      'भुगतान से पहले फंड, बिल और राशि जाँचें। दान देने से घर का बकाया या किराया कम नहीं होता।',
      'ادائیگی سے پہلے فنڈ، بل اور رقم جانچیں۔ عطیے سے گھر کا بل یا کرایہ ادا نہیں ہوتا۔'
    ),
  ],
  refunds: [
    tr(
      'Pay by UPI and submit your UTR. The administrator checks the bank credit before issuing a receipt.',
      'UPI से भुगतान के बाद UTR भेजें। बैंक में पुष्टि के बाद रसीद मिलेगी।',
      'یو پی آئی سے ادائیگی کے بعد حوالہ نمبر بھیجیں۔ تصدیق کے بعد رسید ملے گی۔'
    ),
    tr(
      'If money was debited, check My receipts before paying again. For duplicate or incorrect payments, share the payment ID, date and amount privately with the committee for review.',
      'पैसे कटे हों तो फिर भुगतान करने से पहले मेरी रसीदें देखें। गलत या दोहरे भुगतान की समीक्षा के लिए भुगतान आईडी, तारीख और राशि निजी तौर पर समिति को दें।',
      'رقم کٹ جائے تو دوبارہ ادائیگی سے پہلے میری رسیدیں دیکھیں۔ غلط یا دہری ادائیگی پر کمیٹی کو نجی طور پر ادائیگی آئی ڈی، تاریخ اور رقم دیں۔'
    ),
  ],
}
export function InfoPage({ data }) {
  const org = data.org,
    d = org.directory || {}
  useEffect(() => {
    if (location.hash === '#committee') document.getElementById('committee')?.scrollIntoView()
  }, [])
  return (
    <main className="wrap site-info">
      <div className="info-banner">
        <small>
          {org.masjid} · {org.village}
        </small>
        <h1>{titles[page]}</h1>
      </div>
      <div className="info-columns">
        <section className="panel stack">
          {policies[page] ? (
            <>
              <h2>{org.masjid}</h2>
              {policies[page].map((line) => (
                <p key={line}>{line}</p>
              ))}
              {d[page] && <p className="public-note">{d[page]}</p>}
              {page === 'refunds' && (
                <a className="link" href="/pay.html#mine">
                  {t('My receipts', 'मेरी रसीदें')} →
                </a>
              )}
            </>
          ) : (
            <>
              <h2>{org.masjid}</h2>
              <p>{d.about || intro}</p>
              <h3 id="committee">{committee}</h3>
              {['masjid', 'madrasa'].map((f) => {
                const seats = data.showcase?.filter((r) => r.kind === 'committee' && r.fund === f) || []
                return seats.length ? (
                  <section key={f} className="stack">
                    <h3>{org[f]}</h3>
                    {seats.map((s) => (
                      <article key={s._id} className="panel">
                        {s.photo && <img alt="" width="60" src={s.photo} />}
                        <strong>{s.name}</strong>
                        <p>
                          {s.designation} · {s.start} — {s.end}
                        </p>
                      </article>
                    ))}
                  </section>
                ) : null
              })}
              {d.imam && (
                <p>
                  {tr('Imam', 'इमाम', 'امام')} · {d.imam}
                </p>
              )}
              <p>
                {d.committee ||
                  tr(
                    'Visit the committee at the Masjid for household linking, receipt corrections and account recovery.',
                    'घर जोड़ने, रसीद सुधार और खाता वापसी के लिए मस्जिद में समिति से मिलें।',
                    'گھر جوڑنے، رسید کی درستی یا کھاتے کی بحالی کے لیے مسجد میں کمیٹی سے ملیں۔'
                  )}
              </p>
              <a className="link" href="/guide.html">
                {t('Namaz & Zakat', 'नमाज़ और ज़कात')} →
              </a>
            </>
          )}
        </section>
        <section className="panel stack">
          <h2>{titles.contact}</h2>
          <ContactLinks org={org} />
        </section>
      </div>
    </main>
  )
}
export function DirectoryEditor({ directory = {}, update }) {
  const fields = {
    street: 'Street / landmark',
    district: 'District',
    state: 'State',
    pin: 'PIN code',
    coordinates: 'Map pin (latitude, longitude)',
    phone: 'Phone (+91)',
    whatsapp: 'WhatsApp (+91)',
    email: 'Email',
    hours: 'Visiting hours',
    imam: 'Imam name',
    committee: 'Committee details',
    about: 'About the Masjid',
    instagram: 'Instagram handle',
    facebook: 'Facebook handle',
    youtube: 'YouTube handle',
    privacy: 'Privacy policy note',
    terms: 'Terms note',
    refunds: 'Refund policy note',
  }
  return (
    <details className="directory-edit" id="directory">
      <summary>{tr('Public address & contacts', 'सार्वजनिक पता और संपर्क', 'عوامی پتہ اور رابطہ')}</summary>
      <p>
        Only enter details approved for public display. Leave optional fields blank to hide them. Social links
        use handles, not full URLs.
      </p>
      {Object.entries(fields).map(([key, title]) => {
        const long = ['about', 'privacy', 'terms', 'refunds', 'committee'].includes(key)
        const Tag = long ? 'textarea' : 'input'
        return (
          <label key={key}>
            {title}
            <Tag
              name={'directory-' + key}
              {...(long ? { rows: 3 } : { type: key === 'email' ? 'email' : 'text' })}
              maxLength={long ? 1200 : 150}
              value={directory[key] || ''}
              onChange={(e) => update({ ...directory, [key]: e.target.value })}
            />
          </label>
        )
      })}
      <button className="btn primary" type="submit">
        {t('Save settings', 'सेटिंग्स सहेजें')}
      </button>
    </details>
  )
}
export function Welcome({ user }) {
  const [info, show] = useState(null)
  useEffect(() => {
    let timer
    try {
      const item = JSON.parse(sessionStorage.getItem('welcome'))
      sessionStorage.removeItem('welcome')
      if (item && Date.now() - item.at < 60000) {
        show(item)
        if (!item.failed) timer = setTimeout(() => show(null), 9000)
      }
    } catch {}
    return () => clearTimeout(timer)
  }, [])
  if (!info) return null
  const name = user.fullName || (/^\d{10}$/.test(user.name) ? '' : user.name)
  return (
    <div className="login-greeting" role="status">
      <ShieldCheck />
      <div>
        <b>
          {tr('Welcome', 'स्वागत है', 'خوش آمدید')} {name}
        </b>
        {info.lastLogin && (
          <small>
            {tr('Previous login', 'पिछला लॉग इन', 'پچھلا لاگ ان')} ·{' '}
            {new Date(info.lastLogin).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
          </small>
        )}
        {info.failed > 0 && (
          <small>
            {tr('Recent failed sign-ins', 'हाल के असफल लॉग इन', 'حالیہ ناکام لاگ ان')} · {info.failed}
          </small>
        )}
        <a href="/tools.html?tab=security">
          {tr('Check devices & security', 'डिवाइस और सुरक्षा देखें', 'آلات اور تحفظ دیکھیں')} →
        </a>
      </div>
      <button aria-label={t('Close', 'बंद करें')} onClick={() => show(null)}>
        <X size={18} />
      </button>
    </div>
  )
}
