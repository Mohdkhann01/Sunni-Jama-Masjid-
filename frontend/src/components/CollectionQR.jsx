import { useState } from 'react'
import { useData } from '@/hooks/useData.js'
import { Notice } from './Controls.jsx'

export function CollectionQR({ fund }) {
  const { data, error } = useData('methods?fund=' + fund)
  if (!data?.qr)
    return (
      <Notice error={!!error}>
        {error ||
          (!data
            ? 'Loading QR…'
            : 'Use the committee QR or set its UPI ID in Admin settings → Direct UPI accounts. Only record a verified credit.')}
      </Notice>
    )
  return (
    <div className="panel stack-sm">
      <strong>Committee UPI QR</strong>
      <img src={data.qr} width="210" style={{ maxWidth: '100%' }} alt="Committee UPI payment QR" />
      <strong>{data.upiId}</strong>
      <small>
        The payer enters the amount. Check your bank account and enter the UTR before saving. Scanning alone
        does not confirm payment.
      </small>
    </div>
  )
}
export function HouseMethod({ fund, modes }) {
  const [method, set] = useState(modes[0] || '')
  return (
    <>
      <label>
        Payment received by
        <select name="mode" required value={method} onChange={(e) => set(e.target.value)}>
          {modes.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      {method === 'QR code' && <CollectionQR fund={fund} />}
      <label>
        Reference / UTR {['Cash', 'Other'].includes(method) ? '(optional)' : '(required)'}
        <input key={method} name="ref" required={!['Cash', 'Other'].includes(method)} maxLength={65} />
      </label>
    </>
  )
}
