import { Tools } from './pages/Tools.jsx'
import { Community } from './pages/Community.jsx'
import { Ledger } from '@/pages/admin/Ledger.jsx'
import { useEffect, useState } from 'react'
import { page, isStaff, t } from '@/utils/display.js'
import { useData } from '@/hooks/useData.js'
import { Notice } from '@/components/Controls.jsx'
import { Header, Footer } from '@/components/Layout.jsx'
import { Home } from '@/pages/Home.jsx'
import { FundPage } from '@/pages/FundPage.jsx'
import { PaymentHistory } from './pages/PaymentHistory.jsx'
import { Donate, PayCheckout } from '@/pages/Donate.jsx'
import { Verify } from '@/pages/Verify.jsx'
import { Login } from '@/pages/Login.jsx'
import { Dashboard } from '@/pages/admin/Dashboard.jsx'
import { SettingsPage } from '@/pages/admin/Settings.jsx'
import { Rentals } from '@/pages/admin/Rentals.jsx'

export function App() {
  const [range, setRange] = useState({ period: 'all' }),
    [revision, bump] = useState(0)
  const refresh = () => bump((n) => n + 1)
  const query = new URLSearchParams({ from: range.from || '', to: range.to || '' })
  const { data, error, loading } = useData((isStaff ? 'staff?' : 'public?') + query, revision)
  useEffect(() => {
    if (data && page === 'settings' && location.hash === '#razorpay')
      document.getElementById('razorpay')?.scrollIntoView({ block: 'center' })
  }, [data])
  const { data: showcase = [] } = useData('showcase', revision)
  const params = new URLSearchParams(location.search)
  const review = params.has('review')
  const checkout = params.has('month') || params.has('rent') || params.has('due')
  const Page =
    {
      tools: Tools,
      pay: review ? PaymentHistory : checkout ? PayCheckout : Community,
      guide: Community,
      index: Home,
      verify: Verify,
      'masjid-rentals': Rentals,
      'madrasa-rentals': Rentals,
      masjid: FundPage,
      madrasa: FundPage,
      reports: FundPage,
      donate: Donate,
      login: Login,
      admin: Dashboard,
      settings: SettingsPage,
    }[page] || Ledger
  return (
    <>
      <div className="vtop">
        <a href="/guide.html">{t('Prayer & calendar', 'नमाज़ और कैलेंडर')}</a>
        <button
          onClick={() => {
            localStorage.setItem('sjm-language', localStorage.getItem('sjm-language') === 'ur' ? 'en' : 'ur')
            location.reload()
          }}
        >
          اردو / EN
        </button>
        <button
          onClick={() => {
            document.body.dataset.dark = document.body.dataset.dark === 'yes' ? 'no' : 'yes'
            localStorage.setItem('theme', document.body.dataset.dark)
          }}
        >
          ◐ {t('Theme', 'थीम')}
        </button>
      </div>
      <Header
        data={data && { ...data, org: { ...data.org, logo: showcase.find((x) => x.kind === 'brand')?.logo } }}
      />
      {data?.user && (
        <div className="sjbar">
          {[
            ['tools', t('Workspace', 'प्रबंधन')],
            ['pay', t('Pay', 'भुगतान')],
            ['donate', t('Donate', 'दान')],
            [
              'pay?review',
              data.user.role === 'admin' || data.user.rights?.includes('review')
                ? t('Confirm payments', 'भुगतान की पुष्टि')
                : t('Payment status', 'भुगतान की स्थिति'),
            ],
            ['guide', t('Namaz & Zakat', 'नमाज़ और ज़कात')],
            ...(data.user.role === 'admin'
              ? [
                  ['receipts?new', 'Manual entry'],
                  ['settings', 'Settings'],
                ]
              : []),
          ].map(([k, label]) => (
            <a
              key={k}
              href={'/' + k.replace(/^([a-z-]+)/, '$1.html')}
              aria-current={(page === 'pay' && review ? 'pay?review' : page) === k ? 'page' : undefined}
            >
              {label}
            </a>
          ))}
        </div>
      )}
      {error ? (
        <main className="wrap stack">
          <Notice error>{error}</Notice>
          <button
            className="btn outline"
            onClick={() => {
              setRange({ period: 'all' })
              refresh()
            }}
          >
            {t('Try again', 'फिर कोशिश करें')}
          </button>
        </main>
      ) : data ? (
        !data.user && page !== 'verify' && page !== 'index' && page !== 'guide' ? (
          <Login data={data} />
        ) : (
          <Page {...{ data: { ...data, showcase }, range, setRange, refresh }} />
        )
      ) : (
        <main aria-busy={loading} className="wrap loading">
          <img src="/mark.svg" alt={t('Loading', 'लोड हो रहा है')} width="64" />
        </main>
      )}
      <Footer data={data} />
      <div className="vbottom">
        {[
          ['/', t('Home', 'होम')],
          ['/donate.html', t('Donate', 'दान')],
          ['/pay.html', t('Pay', 'भुगतान')],
          ['/verify.html', t('Verify', 'जाँच')],
          [
            data?.user ? '/tools.html' : '/login.html',
            data?.user ? t('Account', 'खाता') : t('Login', 'लॉग इन'),
          ],
        ].map(([url, title]) => (
          <a key={url} href={url}>
            {title}
          </a>
        ))}
      </div>
    </>
  )
}
