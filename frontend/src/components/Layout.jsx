import { useState } from 'react'
import {
  Languages,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  MapPin,
  Menu,
  Package,
  ReceiptText,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react'
import { api } from '@/api/client.js'
import { defaults, page, isStaff, hindi, t, titles, url } from '@/utils/display.js'
import { Notice } from '@/components/Controls.jsx'

export function Brand({ org = defaults }) {
  return (
    <a href="/" className="brand">
      <img src={org.logo || '/mark.svg'} width="47" height="47" alt="" />
      <span>
        <strong>{hindi && org.masjid === defaults.masjid ? 'सुन्नी जामा मस्जिद' : org.masjid}</strong>
        <small>
          <MapPin size={13} />
          {hindi && org.village === defaults.village ? 'रुआज़ा सैफ़ान पट्टी' : org.village}
        </small>
      </span>
    </a>
  )
}
export function Header({ data }) {
  const [mobile, setMobile] = useState(false),
    [error, setError] = useState('')
  const logout = async () => {
    try {
      await api('logout', {})
      location.href = '/'
    } catch (e) {
      setError(e.message)
    }
  }
  const menu = !data?.user
    ? ['index', 'services', 'accounts', 'verify']
    : ['index', 'masjid', 'madrasa', 'reports', 'verify']
  return (
    <>
      <header>
        <div className="wrap header-inner">
          <Brand org={data?.org} />
          <nav aria-label="Public" className={mobile ? 'open' : ''}>
            {menu.map((key) => (
              <a
                key={key}
                href={['services', 'accounts'].includes(key) ? '/#' + key : url(key)}
                onClick={() => setMobile(false)}
                aria-current={page === key ? 'page' : undefined}
              >
                {key === 'services'
                  ? t('Services', 'सेवाएँ')
                  : key === 'accounts'
                    ? t('Accounts', 'हिसाब')
                    : titles[key]}
              </a>
            ))}
            <a className="mobile-only" href={url('donate')}>
              {titles.donate}
            </a>
            <a
              className="mobile-only"
              href={url(data?.user?.role === 'viewer' ? 'reports' : data?.user ? 'admin' : 'login')}
            >
              {data?.user?.role === 'viewer' ? titles.reports : data?.user ? titles.admin : titles.login}
            </a>
          </nav>
          <div className="utilities">
            <button
              className="lang"
              title={t('Switch to Hindi', 'Switch to English')}
              onClick={() => {
                localStorage.setItem('sjm-language', t('hi', 'en'))
                location.reload()
              }}
            >
              <Languages size={19} />
              {t('हिन्दी', 'English')}
            </button>
            {isStaff || data?.user?.role === 'viewer' ? (
              <button className="btn outline" aria-label={t('Sign out', 'लॉग आउट')} onClick={logout}>
                <LogOut />
                {t('Sign out', 'लॉग आउट')}
              </button>
            ) : (
              <a
                className="btn primary login-link"
                href={url(data?.user?.role === 'viewer' ? 'reports' : data?.user ? 'admin' : 'login')}
              >
                {data?.user ? <LayoutDashboard /> : <LockKeyhole />}
                {data?.user?.role === 'viewer' ? titles.reports : data?.user ? titles.admin : titles.login}
              </a>
            )}
            <button
              aria-expanded={mobile}
              aria-label={t('Menu', 'मेन्यू')}
              className="iconbtn mobile-only"
              onClick={() => setMobile(!mobile)}
            >
              {mobile ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      {isStaff && data?.user && (
        <div className="subnav">
          <nav className="wrap" aria-label="Committee">
            {['admin', 'receipts', 'masjid-rentals', 'settings'].map((k, i) => {
              const Icon = [LayoutDashboard, ReceiptText, Package, Settings][i]
              return (
                <a
                  key={k}
                  href={url(k)}
                  aria-current={
                    page === k || (k === 'masjid-rentals' && page === 'madrasa-rentals') ? 'page' : undefined
                  }
                >
                  <Icon size={17} />
                  {titles[k]}
                </a>
              )
            })}
            <span>{data.user.name}</span>
          </nav>
        </div>
      )}
      <Notice error>{error}</Notice>
      {data?.test && (
        <div className="previewbar">
          {t('Razorpay test mode · No real payments', 'टेस्ट मोड · असली भुगतान नहीं')}
        </div>
      )}
    </>
  )
}
export function Footer({ data }) {
  const org = data?.org || defaults
  const c = data?.content || {}
  return (
    <footer className="community-footer">
      <div className="wrap footer-grid">
        <section><Brand org={org} /><p>{t('Community service, transparent accounts and secure payments.', 'सामुदायिक सेवा, पारदर्शी हिसाब और सुरक्षित भुगतान।')}</p></section>
        <section><h3>{t('Quick links', 'महत्वपूर्ण लिंक')}</h3>
          <a href="/donate.html">{t('Donate online', 'ऑनलाइन दान')}</a>
          <a href="/pay.html">{t('Pay dues & rent', 'बकाया और किराया')}</a>
          <a href="/verify.html">{t('Verify receipt', 'रसीद जाँचें')}</a>
          <a href="/reports.html">{t('Accounts & reports', 'हिसाब और रिपोर्ट')}</a>
        </section>
        <section><h3>{t('Contact the committee', 'समिति से संपर्क')}</h3>
          <p>{c.contactAddress || org.village}</p>
          {c.contactPhone && <a href={'tel:' + c.contactPhone.replace(/[^+0-9]/g, '')}>{c.contactPhone}</a>}
          {c.contactEmail && <a href={'mailto:' + c.contactEmail}>{c.contactEmail}</a>}
          {!c.contactPhone && !c.contactEmail && <p>{t('Contact details not yet published.', 'संपर्क विवरण अभी प्रकाशित नहीं हैं।')}</p>}
        </section>
      </div>
      <div className="wrap footer-bottom"><span>© {new Date().getFullYear()} {org.masjid}</span><span>{t('INR · India Standard Time', 'भारतीय रुपये · भारतीय समय')}</span><a href="/login.html"><ShieldCheck size={17}/>{t('Account access', 'खाता लॉग इन')}</a></div>
    </footer>
  )
}
