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
  Users,
  WalletCards,
  BadgeIndianRupee,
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
        <a className="btn primary" href="/tools.html?tab=village">
          {t('Village & committee', 'गाँव और समिति')} →
        </a>
        <Period {...{ range, setRange }} />
      </div>
      {!data.user.delegated && <Today key={data.report?.all?.income + '-' + data.report?.all?.expense} />}
      <h2 className="desk-title">{t('Daily work', 'रोज़ का काम')}</h2>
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
            'settings#upi',
            t('Online payments', 'ऑनलाइन भुगतान'),
            data.donations ? (data.test ? 'Test mode' : 'Enabled') : 'Set up UPI',
          ],
        ]
          .map((item, i) => [
            ...item,
            [PenLine, HousePlus, CalendarDays, Wallet, Package, LibraryBig, BadgeCheck, Search, CreditCard][
              i
            ],
          ])
          .concat(
            data.user.delegated
              ? []
              : [
                  [
                    'tools?tab=village&section=house',
                    t('House register', 'घर रजिस्टर'),
                    t('Add homes, issue dues or collect', 'घर जोड़ें और चंदा लें'),
                    Users,
                  ],
                  [
                    'tools?tab=village&section=expense',
                    t('Expense requests', 'खर्च के अनुरोध'),
                    t('Review and post payouts', 'जाँच और भुगतान'),
                    WalletCards,
                  ],
                  [
                    'tools?tab=fees',
                    t('Madrasa fees', 'मदरसा फीस'),
                    t('Record fees and issue receipts', 'फीस और रसीद'),
                    BadgeIndianRupee,
                  ],
                ]
          )
          .filter(
            ([dest]) => !data.user.delegated || !['receipts?new', 'pay#bills', 'settings#upi'].includes(dest)
          )
          .map(([dest, title, hint, Icon]) => {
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
        <a href="/tools.html?tab=students">Fee accounts</a>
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
