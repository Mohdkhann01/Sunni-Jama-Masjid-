import { createRoot } from 'react-dom/client'
import { App } from './App.jsx'
import './styles/style.css'
import './styles/register.css'

createRoot(document.getElementById('root')).render(<App />)
import './styles/portal.css'
import './styles/refine.css'
document.body.dataset.dark = localStorage.getItem('theme') || 'no'
if ('serviceWorker' in navigator && import.meta.env.PROD)
  navigator.serviceWorker.register('/sw.js').catch(() => {})
import './styles/identity.css'
