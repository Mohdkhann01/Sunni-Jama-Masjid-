import { House, HeartHandshake, Wallet, ScanLine, CircleUserRound } from 'lucide-react'
import { useSession } from './hooks/useSession.js'
import { Warmup } from '@/components/Recovery.jsx'
import { lazy, Suspense } from 'react'
const Tools = lazy(() => import('./pages/Tools.jsx').then((m) => ({ default: m.Tools })))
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
import { InfoPage, publicPages, Welcome } from './pages/Information.jsx'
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
    if (data && page === 'settings' && location.hash === '#upi')
      document.getElementById('upi')?.scrollIntoView({ block: 'center' })
  }, [data])
  const {
    data: showcase = [],
    loading: showcaseLoading,
    error: showcaseError,
  } = useData('showcase', revision)
  const params = new URLSearchParams(location.search)
  useSession(data?.user)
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
    }[page] || (publicPages.includes(page) ? InfoPage : Ledger)
  return (
    <>
      {page !== 'index' && (
        <>
          {' '}
          <div className="vtop">
            <a href="/guide.html">{t('Prayer & calendar', 'नमाज़ और कैलेंडर')}</a>
            <button
              onClick={() => {
                localStorage.setItem(
                  'sjm-language',
                  localStorage.getItem('sjm-language') === 'ur' ? 'en' : 'ur'
                )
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
            data={
              data && { ...data, org: { ...data.org, logo: showcase.find((x) => x.kind === 'brand')?.logo } }
            }
          />
          {data?.user && (
            <div className="sjbar">
              {[
                ['tools', t('Workspace', 'प्रबंधन')],
                ['pay', t('Pay', 'भुगतान')],
                ['donate', t('Donate', 'दान')],
                [
                  (data.user.role === 'admin' && !data.user.delegated) || data.user.rights?.includes('review')
                    ? 'pay?review'
                    : 'pay#mine',
                  (data.user.role === 'admin' && !data.user.delegated) || data.user.rights?.includes('review')
                    ? t('Earlier requests', 'पुराने अनुरोध')
                    : t('My receipts', 'मेरी रसीदें'),
                ],
                ['guide', t('Namaz & Zakat', 'नमाज़ और ज़कात')],
                ...(data.user.role === 'admin' && !data.user.delegated
                  ? [
                      ['receipts?new', t('Manual entry', 'मैन्युअल एंट्री')],
                      ['settings', t('Settings', 'सेटिंग्स')],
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
        </>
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
        !data.user &&
        !publicPages.includes(page) &&
        page !== 'verify' &&
        page !== 'donate' &&
        page !== 'index' &&
        page !== 'guide' ? (
          <Login data={data} />
        ) : (
          <Suspense fallback={<Warmup />}>
            <Page
              {...{ data: { ...data, showcase, showcaseLoading, showcaseError }, range, setRange, refresh }}
            />
          </Suspense>
        )
      ) : (
        <main aria-busy={loading} className="wrap loading">
          <img src="/mark.svg" alt={t('Loading', 'लोड हो रहा है')} width="64" />
          <Warmup />
        </main>
      )}
      {data?.user && <Welcome user={data.user} />}
      <Footer data={data} />
      {page !== 'index' && (
        <nav className="vbottom" aria-label={t('Menu', 'मेन्यू')}>
          {[
            ['/', t('Home', 'होम')],
            ['/donate.html', t('Donate', 'दान')],
            ['/pay.html', t('Pay', 'भुगतान')],
            ['/verify.html', t('Verify', 'जाँच')],
            [
              data?.user ? '/tools.html' : '/login.html',
              data?.user ? t('Account', 'खाता') : t('Login', 'लॉग इन'),
            ],
          ].map(([url, title], index) => {
            const Icon = [House, HeartHandshake, Wallet, ScanLine, CircleUserRound][index]
            return (
              <a
                key={url}
                href={url}
                aria-current={url === (page === 'index' ? '/' : '/' + page + '.html') ? 'page' : undefined}
              >
                <Icon size={19} aria-hidden="true" />
                {title}
              </a>
            )
          })}
        </nav>
      )}
    </>
  )
}
