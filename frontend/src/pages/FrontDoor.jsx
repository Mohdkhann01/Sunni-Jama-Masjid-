import { useState, useEffect, useRef } from 'react'
import {
  HandHeart,
  Wallet,
  ShieldCheck,
  ArrowUpRight,
  ArrowRight,
  Menu,
  UserRound,
  MapPin,
  Languages,
  House,
  ReceiptText,
  BookOpen,
  Landmark,
  ChevronDown,
  IndianRupee,
  X,
} from 'lucide-react'
import { t, nameOf, funds } from '@/utils/display.js'
import { api } from '@/api/client.js'
import './frontDoor.css'

function Navigation({ data, verify }) {
  const [open, toggle] = useState(false),
    [error, fail] = useState('')
  const ref = useRef(null)
  const lang = document.documentElement.lang || 'en'
  const user = data.user
  const logo = data.showcase?.find((x) => x.kind === 'brand')?.logo
  function language(code) {
    localStorage.setItem('sjm-language', code)
    location.reload()
  }
  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (e.key === 'Escape' || (e.type === 'pointerdown' && !ref.current?.contains(e.target))) toggle(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <header className="wrap" ref={ref}>
      <a className="brand" href="/">
        <img className={logo ? 'custom' : ''} src={logo || '/mark.svg'} alt="" />
        <div>
          {data.org.masjid}
          <small>{data.org.village}</small>
        </div>
      </a>
      <nav
        className={open ? 'open' : ''}
        id="home-nav"
        onClick={(e) => {
          if (e.target.closest('a')) toggle(false)
        }}
      >
        <a href="/" aria-current="page">
          {t('Home', 'होम')}
        </a>
        <a href="#services">{t('Services', 'सेवाएँ')}</a>
        <a href="#accounts">{t('Accounts', 'हिसाब')}</a>
        <a href="#services" onClick={verify}>
          {t('Verify receipt', 'रसीद जाँचें')}
        </a>
      </nav>
      <div className="flex">
        <button className="language" aria-expanded={open} onClick={() => toggle(!open)}>
          <Languages />
          {lang === 'en' ? 'हिन्दी' : 'English'}
        </button>
        <a
          className="login"
          href={user ? (user.role === 'admin' ? '/admin.html' : '/pay.html') : '/login.html'}
        >
          <UserRound />
          {user
            ? user.role === 'admin'
              ? t('Dashboard', 'डैशबोर्ड')
              : t('Account', 'खाता')
            : t('Login', 'लॉग इन')}
        </a>
        <button
          className="mobile"
          aria-label={t('Menu', 'मेन्यू')}
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
      {open && (
        <div className="prefs">
          <div>
            {[
              ['en', 'English'],
              ['hi', 'हिन्दी'],
              ['ur', 'اردو'],
            ].map(([code, title]) => (
              <button key={code} lang={code} aria-pressed={lang === code} onClick={() => language(code)}>
                {title}
              </button>
            ))}
          </div>
          <button
            onClick={() => {
              const theme = document.body.dataset.dark === 'yes' ? 'no' : 'yes'
              localStorage.setItem('theme', theme)
              document.body.dataset.dark = theme
              toggle(false)
            }}
          >
            ◐ {t('Theme', 'थीम')}
          </button>
          <a href="/guide.html">{t('Namaz & Zakat', 'नमाज़ और ज़कात')}</a>
          {user && (
            <>
              <a href="/tools.html">{t('Workspace', 'प्रबंधन')}</a>
              <a href="/pay.html#mine">{t('My receipts', 'मेरी रसीदें')}</a>
              <button
                onClick={async () => {
                  try {
                    await api('logout', {})
                    location.replace('/')
                  } catch (e) {
                    fail(e.message)
                  }
                }}
              >
                {t('Sign out', 'लॉग आउट')}
              </button>
            </>
          )}
          {error && <small role="alert">{error}</small>}
        </div>
      )}
    </header>
  )
}

export function FrontDoor({ data }) {
  const [tab, select] = useState(0),
    [fund, setFund] = useState('masjid'),
    [amount, setAmount] = useState(''),
    [due, setDue] = useState('bills'),
    [id, setId] = useState('')
  const c = data.content || {}
  const title = c.homeTitle || data.org.masjid
  const verify = () => {
    select(2)
    requestAnimationFrame(() => document.getElementById('receipt-code')?.focus({ preventScroll: true }))
  }
  function submit(e) {
    e.preventDefault()
    if (tab === 0) location.assign('/donate.html?' + new URLSearchParams({ fund, amount }))
    else if (tab === 1) location.assign('/pay.html#' + due)
    else location.assign('/verify.html#' + encodeURIComponent(id.replace(/\s+/g, '').toUpperCase()))
  }
  return (
    <div id="frontdoor">
      <div className="hero">
        <Navigation {...{ data, verify }} />
        <div className="wrap copy">
          <div className="tag">
            <MapPin />
            {data.org.village}
          </div>
          <h1>
            {title === 'Sunni Jama Masjid' ? (
              <>
                Sunni Jama
                <br />
                Masjid
              </>
            ) : (
              title
            )}
            <span>.</span>
          </h1>
          {c.homeSubtitle && <b>{c.homeSubtitle}</b>}
          <p>
            {c.homeDescription ||
              t(
                'Support the Masjid and Madrasa, pay your dues and follow how community funds are used.',
                'मस्जिद और मदरसे की मदद करें, बकाया चुकाएँ और चंदे का हिसाब देखें।'
              )}
          </p>
        </div>
      </div>
      <div id="services" className="wrap action">
        <div className="tabs" role="group" aria-label={t('Services', 'सेवाएँ')}>
          {[
            [HandHeart, t('Donate', 'दान')],
            [Wallet, t('Pay dues & rent', 'बकाया और किराया')],
            [ShieldCheck, t('Verify receipt', 'रसीद जाँचें')],
          ].map(([Icon, label], i) => (
            <button key={i} aria-pressed={tab === i} aria-label={label} onClick={() => select(i)}>
              <Icon />
              <span className="long-label">{label}</span>
              <span className="short-label">{[label, t('Pay dues', 'बकाया'), t('Verify', 'जाँच')][i]}</span>
            </button>
          ))}
        </div>
        <form onSubmit={submit}>
          {tab === 0 ? (
            <>
              <label>
                {t('Donate to', 'दान दें')}
                <span className="field">
                  <Landmark />
                  <select value={fund} onChange={(e) => setFund(e.target.value)}>
                    {funds.map((f) => (
                      <option value={f} key={f}>
                        {nameOf(f)}
                      </option>
                    ))}
                  </select>
                  <span />
                  <ChevronDown />
                </span>
              </label>
              <label>
                {t('Amount', 'राशि')}
                <span className="field">
                  <IndianRupee />
                  <input
                    type="number"
                    min="1"
                    max="10000000"
                    step="0.01"
                    required
                    inputMode="decimal"
                    placeholder={t('Enter amount', 'राशि दर्ज करें')}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </span>
              </label>
            </>
          ) : tab === 1 ? (
            <label className="wide">
              {t('Payment type', 'भुगतान का प्रकार')}
              <span className="field">
                <House />
                <select value={due} onChange={(e) => setDue(e.target.value)}>
                  <option value="bills">{t('House dues', 'घर का बकाया')}</option>
                  <option value="rent">{t('Pay rent', 'किराया चुकाएँ')}</option>
                </select>
                <span />
                <ChevronDown />
              </span>
            </label>
          ) : (
            <label className="wide">
              {t('Receipt or voucher ID', 'रसीद या वाउचर आईडी')}
              <span className="field">
                <ReceiptText />
                <input
                  id="receipt-code"
                  required
                  pattern="[A-Za-z0-9\-]+"
                  maxLength={40}
                  autoComplete="off"
                  placeholder={t('Enter receipt ID', 'रसीद आईडी लिखें')}
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                />
              </span>
            </label>
          )}
          <button className="submit">
            {
              [
                t('Donate now', 'दान करें'),
                data.user ? t('Go to dues', 'बकाया देखें') : t('Login to pay', 'भुगतान के लिए लॉग इन करें'),
                t('Verify receipt', 'रसीद जाँचें'),
              ][tab]
            }
            <ArrowRight />
          </button>
        </form>
      </div>
      <section className="wrap" id="accounts">
        <div className="label">{t('Financial transparency', 'वित्तीय पारदर्शिता')}</div>
        <div className="spread">
          <h2>{t('Community accounts', 'सामुदायिक हिसाब')}</h2>
          <a href="/reports.html">
            {t('View all reports', 'सभी रिपोर्ट देखें')}
            <ArrowUpRight />
          </a>
        </div>
        <div className="cards">
          {funds.map((f, i) => {
            const Icon = i ? BookOpen : Landmark
            return (
              <a key={f} href={'/' + f + '.html'}>
                <i>
                  <Icon />
                </i>
                <div>
                  {i ? t('Madrasa accounts', 'मदरसे का हिसाब') : t('Masjid accounts', 'मस्जिद का हिसाब')}
                  <small>{t('Income, expenses and balance', 'आमदनी, खर्च और शेष')}</small>
                </div>
                <ArrowUpRight />
              </a>
            )
          })}
        </div>
      </section>
    </div>
  )
}
