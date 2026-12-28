import { MapPin } from 'lucide-react'
import { defaults, hindi } from '@/utils/display.js'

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
