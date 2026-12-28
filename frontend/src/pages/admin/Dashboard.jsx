import {
  PenLine,
  HousePlus,
  CalendarDays,
  Wallet,
  Package,
  LibraryBig,
  BadgeCheck,
  Search,
  CreditCard,
} from 'lucide-react'
import { Today } from '@/components/Recovery.jsx'
import { Books } from '../Books.jsx'
import { t } from '@/utils/display.js'
import { Period, CustomDates } from '@/components/Period.jsx'
import { Metrics } from '@/components/Metrics.jsx'
import { FundCards } from '@/components/FundCards.jsx'
import { LedgerTable } from '@/components/LedgerTable.jsx'
import { ReportTools } from '@/components/ReportTools.jsx'

export function Dashboard({ data, range, setRange, refresh }) {
  return (
    <main className="wrap">
      <div className="line titlebox">
        <div>
          <h1>{t('Committee dashboard', 'समिति डैशबोर्ड')}</h1>
          <p>
            {data.org.masjid} · {data.org.village}
          </p>
        </div>
        <Period {...{ range, setRange }} />
      </div>
      {!data.user.delegated && <Today key={data.report?.all?.income + '-' + data.report?.all?.expense} />}
      <section className="quickwork">
        {[
          ['receipts?new', t('Manual entry', 'मैन्युअल एंट्री'), t('New income or expense', 'नई आमदनी या खर्च')],
          ['pay#link', t('Link a member', 'सदस्य जोड़ें'), t('Verify the household', 'घर की पुष्टि करें')],
          [
            'pay#billing',
            t('Issue a bill', 'बिल बनाएँ'),
            t('One house or all active houses', 'एक या सभी सक्रिय घर'),
          ],
          ['pay#bills', t('Collect dues', 'बकाया जमा करें'), t('Record cash or UPI', 'नकद या UPI दर्ज करें')],
          [
            'masjid-rentals',
            t('Masjid rentals', 'मस्जिद किराया'),
            t('Issue, collect or return', 'दें, वसूली या वापसी'),
          ],
          [
            'madrasa-rentals',
            t('Madrasa rentals', 'मदरसा किराया'),
            t('Issue, collect or return', 'दें, वसूली या वापसी'),
          ],
          [
            'pay?review',
            t('Confirm payments', 'भुगतान की पुष्टि'),
            t('Verify cash and transfers', 'नकद और ट्रांसफ़र जाँचें'),
          ],
          ['receipts', t('Find receipts', 'रसीद खोजें'), t('Download or share', 'डाउनलोड या साझा करें')],
          [
            'settings#razorpay',
            t('Online payments', 'ऑनलाइन भुगतान'),
            data.donations ? (data.test ? 'Test mode' : 'Enabled') : 'Set up Razorpay',
          ],
        ]
          .filter(
            ([dest]) =>
              !data.user.delegated || !['receipts?new', 'pay#bills', 'settings#razorpay'].includes(dest)
          )
          .map(([dest, title, hint], i) => {
            const Icon =
              [PenLine, HousePlus, CalendarDays, Wallet, Package, LibraryBig, BadgeCheck, Search, CreditCard][
                i
              ] || PenLine
            return (
              <a key={dest} href={'/' + dest.replace(/^([a-z-]+)/, '$1.html')}>
                <Icon className="quick-icon" size={22} aria-hidden="true" />
                <strong>{title}</strong>
                <small>{hint}</small>
              </a>
            )
          })}
      </section>
      <div className="flowlinks">
        <a href="/tools.html?tab=books">Account books</a>
        <a href="/tools.html?tab=students">Madrasa</a>
        <a href="/tools.html?tab=families">Families</a>
        <a href="/tools.html?tab=security">Access & security</a>
        <a href="/tools.html?tab=brand">Website & receipts</a>
      </div>
      <Books compact />
      <CustomDates {...{ range, setRange }} />
      <Metrics values={data.report.all} period={range.period} />
      <div className="line section-head ledger-head">
        <h2>{t('Manage accounts', 'खातों का प्रबंधन')}</h2>
      </div>
      <FundCards report={data.report} period={range.period} manage />
      <ReportTools {...{ data, range }} />
      <LedgerTable data={data} refresh={refresh} range={range} compact />
    </main>
  )
}
