import { CollectionQR } from './CollectionQR.jsx'
import { Photo } from './Photo.jsx'
import { requestId } from '@/utils/requestId.js'
import { useData } from '@/hooks/useData.js'
import { useState, useRef } from 'react'
import { api } from '@/api/client.js'
import { localTime, t, nameOf, money, today } from '@/utils/display.js'
import { Modal, Notice, Select, Consent } from '@/components/Controls.jsx'

export function RentalForm({ action, fund, actions, item, loan, close, done, data }) {
  const members = useData('users')
  const [member, selectMember] = useState('')
  const [busy, wait] = useState(false),
    [msg, fail] = useState(''),
    [mode, choose] = useState('Cash'),
    [consent, agree] = useState(false)
  const key = useRef(requestId()),
    editing = ['add', 'edit'].includes(action),
    issue = action === 'issue'
  async function submit(e) {
    e.preventDefault()
    fail('')
    wait(true)
    try {
      const fields = Object.fromEntries(new FormData(e.currentTarget))
      const result = await api('rentals', {
        ...fields,
        active: fields.active === 'on',
        fund,
        action,
        requestId: key.current,
        itemId: item?._id,
        version: item?.version,
        loanId: loan?.id,
        mode,
        consent,
      })
      done(result.entry)
    } catch (err) {
      fail(err.message)
      wait(false)
    }
  }
  return (
    <Modal
      title={actions[action]}
      close={() => {
        if (!busy) close()
      }}
      wide
    >
      <form className="stack" onSubmit={submit}>
        <p>
          {nameOf(fund)}
          {item ? ' · ' + item.name : ''}
          {loan ? ' · ' + loan.party + ' · ' + money(loan.outstanding) + ' ' + t('due', 'बाकी') : ''}
        </p>
        {editing && (
          <div className="columns">
            <label>
              {t('Item name', 'सामान का नाम')}
              <input name="name" required maxLength={60} defaultValue={item?.name} />
            </label>
            <label>
              {t('Total units', 'कुल संख्या')}
              <input
                type="number"
                min={1}
                max={99999}
                required
                name="stock"
                defaultValue={item?.stock || 1}
              />
            </label>
          </div>
        )}
        {(editing || issue) && (
          <div className="columns">
            <label>
              {t('Rate per unit (₹)', 'प्रति सामान दर (₹)')}
              <input
                type="number"
                min={1}
                step=".01"
                required
                name="rate"
                defaultValue={item ? item.rate / 100 : ''}
              />
            </label>
            <label>
              {t('Billing', 'किराये का आधार')}
              <Select name="basis" defaultValue={item?.basis || 'day'}>
                <option value="day">{t('Per calendar day', 'प्रति दिन')}</option>
                <option value="fixed">{t('Fixed per hire', 'एक बार का किराया')}</option>
              </Select>
            </label>
          </div>
        )}
        {editing && (
          <label>
            Item photo
            <Photo name="photo" initial={item?.photo} />
          </label>
        )}
        {issue && (
          <div className="columns">
            <label>
              Deposit held separately ₹
              <input disabled={!!data.user?.delegated} name="deposit" type="number" min="1" step=".01" />
            </label>
            <label>
              Late fee per day ₹<input name="lateFee" type="number" min="1" step=".01" />
            </label>
          </div>
        )}
        {action === 'return' && (
          <>
            <label>
              Units returned
              <input
                type="number"
                required
                name="returnQty"
                min="1"
                defaultValue={loan.qty - (loan.parts || []).reduce((n, p) => n + p.qty, 0)}
              />
            </label>
            <label>
              Condition
              <select name="condition">
                <option>Good</option>
                <option>Damaged</option>
                <option>Lost</option>
              </select>
            </label>
            <label>
              Additional damage charge ₹<input type="number" min="1" step=".01" name="damage" />
            </label>
            {loan.deposit > 0 && !data.user?.delegated && (
              <label className="check-row">
                <input type="checkbox" name="depositReturned" />
                Deposit returned on final return
              </label>
            )}
          </>
        )}
        {action === 'edit' && (
          <label className="check-row">
            <input type="checkbox" name="active" defaultChecked={item.active} />
            {t('Available for new rentals', 'नए किराये के लिए उपलब्ध')}
          </label>
        )}
        {(issue || action === 'assign') && (
          <>
            <label>
              {t('Link a member account', 'सदस्य का खाता जोड़ें')}
              <select
                name="member"
                value={member}
                onChange={(e) => selectMember(e.target.value)}
                required={action === 'assign'}
              >
                <option value="">
                  {action === 'assign' ? 'Choose a member' : 'Offline rental · link later'}
                </option>
                {members.data
                  ?.filter((u) => u.role === 'viewer' && u.active)
                  .map((u) => (
                    <option key={u.name} value={u.name}>
                      {[u.fullName, u.name].filter(Boolean).join(' · ')}
                    </option>
                  ))}
              </select>
            </label>
            {members.error && <Notice error>{members.error}</Notice>}
            <small>
              Verify the borrower before linking. This account will see dues and past receipts for this
              rental.
            </small>
          </>
        )}
        {issue && (
          <>
            <div className="columns">
              <label>
                {t('Borrower name', 'किरायेदार का नाम')}
                <input
                  key={member}
                  defaultValue={members.data?.find((u) => u.name === member)?.fullName || ''}
                  name="party"
                  maxLength="75"
                  required
                />
              </label>
              <label>
                {t('Mobile (optional)', 'मोबाइल (वैकल्पिक)')}
                <input
                  key={member}
                  defaultValue={/^[6-9][0-9]{9}$/.test(member) ? member : ''}
                  name="phone"
                  type="tel"
                  maxLength={18}
                />
              </label>
              <label>
                {t('Quantity', 'संख्या')} · {item.available} {t('available', 'उपलब्ध')}
                <input type="number" name="qty" min={1} max={item.available} defaultValue="1" required />
              </label>
              <label>
                {t('Address (private)', 'पता (निजी)')}
                <input name="address" maxLength="120" />
              </label>
              <label>
                {t('Issue date', 'देने की तारीख')}
                <input name="start" required type="date" defaultValue={today()} max={today()} />
              </label>
              <label>
                {t('Return due', 'वापसी की तारीख')}
                <input name="due" required type="date" defaultValue={today()} />
              </label>
            </div>
            <Notice>
              {t(
                'Daily rent includes both the issue and return dates. Use Collect rent for a full or partial payment.',
                'देने और लौटाने का दिन दोनों गिने जाएँगे। पूरी या आंशिक रकम अलग से जमा करें।'
              )}
            </Notice>
          </>
        )}
        {action === 'extend' && (
          <label>
            {t('New due date', 'नई तारीख')}
            <input name="due" required type="date" min={loan.start} defaultValue={loan.due} />
          </label>
        )}
        {action === 'return' && (
          <label>
            {t('Actual return date', 'वापसी की असली तारीख')}
            <input
              name="returned"
              required
              type="date"
              min={loan.start}
              max={today()}
              defaultValue={today()}
            />
          </label>
        )}
        {['issue', 'return'].includes(action) && (
          <label>
            {t('Condition or private note', 'स्थिति या निजी टिप्पणी')}
            <input name="note" maxLength="180" />
          </label>
        )}
        {action === 'cancel' && (
          <label>
            {t('Reason for cancellation', 'रद्द करने का कारण')}
            <input name="reason" required maxLength={160} />
          </label>
        )}
        {action === 'pay' && (
          <>
            <div className="columns">
              <label>
                {t('Amount received (₹)', 'मिली रकम (₹)')}
                <input
                  type="number"
                  name="amount"
                  required
                  min="1"
                  max={loan.outstanding / 100}
                  step=".01"
                  defaultValue={loan.outstanding / 100}
                />
              </label>
              <label>
                {t('Date & time (IST)', 'तारीख और समय')}
                <input
                  name="when"
                  required
                  type="datetime-local"
                  defaultValue={localTime()}
                  min={loan.start + 'T00:00'}
                  max={localTime(Date.now() + 60000)}
                />
              </label>
              <label>
                {t('Payment method', 'भुगतान का तरीका')}
                <Select value={mode} onChange={(e) => choose(e.target.value)}>
                  {data.formOptions.modes.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </Select>
              </label>
              {mode === 'QR code' && <CollectionQR fund={fund} />}
              <label>
                {t('Reference', 'संदर्भ')}
                <input key={mode} name="ref" maxLength="65" required={!['Cash', 'Other'].includes(mode)} />
              </label>
            </div>
            {loan.phone && <Consent checked={consent} onChange={agree} />}
            <Notice>
              {t('This adds income and creates a receipt for', 'इससे आमदनी और रसीद बनेगी') +
                ' ' +
                data.org[fund] +
                (consent && data.whatsapp ? ' · WhatsApp +91 ' + loan.phone : '')}
            </Notice>
          </>
        )}
        <Notice error>{msg}</Notice>
        <button disabled={busy} className={'btn ' + (action === 'cancel' ? 'red' : 'primary')}>
          {busy ? t('Saving…', 'सेव हो रहा है…') : actions[action]}
        </button>
      </form>
    </Modal>
  )
}
