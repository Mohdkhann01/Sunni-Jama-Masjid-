import { useState, useEffect, useRef } from 'react'
import {
  Languages,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  Settings,
  X,
} from 'lucide-react'
import { api } from '@/api/client.js'
import { page, isStaff, t, titles, url } from '@/utils/display.js'
import { Notice } from '@/components/Controls.jsx'

import { Brand } from './Brand.jsx'
export { Brand }
export function Header({ data }) {
  const [mobile, setMobile] = useState(false),
    [error, setError] = useState('')
  const header = useRef(null)
  const toggle = useRef(null)
  useEffect(() => {
    if (!mobile) return
    function dismiss(event) {
      if (event.key === 'Escape') {
        setMobile(false)
        toggle.current?.focus()
      }
      if (event.type === 'pointerdown' && !header.current?.contains(event.target)) setMobile(false)
    }
    document.addEventListener('keydown', dismiss)
    document.addEventListener('pointerdown', dismiss)
    return () => {
      document.removeEventListener('keydown', dismiss)
      document.removeEventListener('pointerdown', dismiss)
    }
  }, [mobile])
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
      <header ref={header}>
        <div className="wrap header-inner">
          <Brand org={data?.org} />
          <nav id="public-navigation" aria-label="Public" className={mobile ? 'open' : ''}>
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
              ref={toggle}
              aria-controls="public-navigation"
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
        <div className="previewbar">{t('UPI test mode · No real payments', 'टेस्ट मोड · असली भुगतान नहीं')}</div>
      )}
    </>
  )
}
export { Footer } from '../pages/Information.jsx'
