import { PublicExtras, Slides } from './PublicExtras.jsx'
import { t } from '@/utils/display.js'
import { Period, CustomDates } from '@/components/Period.jsx'
import { Metrics } from '@/components/Metrics.jsx'
import { ReceiptText, HandHeart, House, BookOpen } from 'lucide-react'
import './home.css'
import { FundCards } from '@/components/FundCards.jsx'

export function Home({ data, range, setRange }) {
  const c = data.content || {}
  const prayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha', 'Jumuah'].filter((k) => c[k])
  return (
    <main className="landing">
      <section className="panorama">
        <div className="wrap">
          <div className="kicker">{data.org.village}</div>
          <h1>
            {c.homeTitle || data.org.masjid}
            <br />
            <em>{c.homeSubtitle || t('A place to belong', 'हम सबकी मस्जिद')}</em>
          </h1>
          <p>
            {c.homeDescription ||
              t(
                'Join us in prayer, support our madrasa and see how the community’s contributions are spent.',
                'नमाज़ में शामिल हों, मदरसे का साथ दें और जानें कि हमारे चंदे का इस्तेमाल कहाँ होता है।'
              )}
          </p>
          <div className="controls">
            <a className="btn primary" href="#services">
              {t('Explore services', 'सेवाएँ देखें')} ↓
            </a>
            <a className="btn outline" href="/verify.html">
              {t('Verify receipt', 'रसीद जाँचें')}
            </a>
          </div>
        </div>
      </section>
      <Slides rows={data.showcase || []} />
      {c.notice && (
        <div className="bulletin">
          <div className="wrap">
            <b>{t('Announcement', 'सूचना')}</b>　{c.notice}
          </div>
        </div>
      )}
      <div className="wrap">
        {prayers.length > 0 && (
          <section className="prayerline">
            <h2>{t('Prayer times', 'नमाज़ का समय')}</h2>
            {prayers.map((k) => (
              <div key={k}>
                {k}
                <strong>{c[k]}</strong>
              </div>
            ))}
          </section>
        )}
        <section id="services">
          <div className="kicker">{t('Community services', 'सामुदायिक सेवाएँ')}</div>
          <h2>{t('How can we help?', 'आप क्या करना चाहेंगे?')}</h2>
          <div className="servicegrid">
            {[
              [
                ReceiptText,
                'verify',
                t('Find a receipt', 'रसीद खोजें'),
                t(
                  'Enter your receipt ID to verify a payment or download a copy.',
                  'रसीद आईडी डालकर भुगतान जाँचें या पीडीएफ़ लें।'
                ),
              ],
              [
                HandHeart,
                'donate',
                t('Make a donation', 'दान करें'),
                t(
                  'Choose the Masjid or Madrasa fund and contribute online.',
                  'मस्जिद या मदरसे के लिए ऑनलाइन चंदा दें।'
                ),
              ],
              [
                House,
                'pay',
                t('Pay dues & rent', 'बकाया और किराया'),
                t(
                  'Check your household balance and settle rental charges.',
                  'अपने घर का बकाया देखें और किराया चुकाएँ।'
                ),
              ],
              [
                BookOpen,
                'guide',
                t('Namaz & Zakat', 'नमाज़ और ज़कात'),
                t(
                  'Read about prayer and giving with Quran and Hadith references.',
                  'क़ुरआन और हदीस के हवाले से नमाज़ और ज़कात को समझें।'
                ),
              ],
            ].map(([Icon, path, title, desc]) => (
              <a key={path} href={'/' + path + '.html'}>
                <Icon size={32} />
                <h3>{title}</h3>
                <p>{desc}</p>
                <span>{!data.user && path !== 'verify' ? t('Sign in', 'लॉग इन') : t('Open', 'खोलें')} ↗</span>
              </a>
            ))}
          </div>
        </section>
        <PublicExtras rows={data.showcase} />
        <section id="accounts">
          <div className="line section-head">
            <h2>{t('Community accounts', 'सामुदायिक हिसाब')}</h2>
            {data.showMonths && <Period {...{ range, setRange }} />}
          </div>
          {data.showMonths && <CustomDates {...{ range, setRange }} />}
          <Metrics values={data.report?.all || data.homeTotals} period={range.period} />
        </section>
        {data.report?.masjid && Object.keys(data.report.all).length > 0 && (
          <section className="break-section">
            <div className="section-head line">
              <h2>{t('Fund breakdown', 'फंड का विवरण')}</h2>
            </div>
            <FundCards report={data.report} period={range.period} />
          </section>
        )}
      </div>
      <section className="joinband">
        <div className="wrap">
          <h2>{t('Masjid & Madrasa reports', 'मस्जिद और मदरसे की रिपोर्ट')}</h2>
          <a className="btn" href="/reports.html">
            {data.user ? t('View reports', 'रिपोर्ट देखें') : t('Sign in for reports', 'रिपोर्ट के लिए लॉग इन')} →
          </a>
        </div>
      </section>
    </main>
  )
}
