import './fonts.css'
import { createRoot } from 'react-dom/client'
import App from './App'
import { SingleWindow } from './single'
import './style.css'

createRoot(document.getElementById('root')!).render(<SingleWindow><App /></SingleWindow>)

// Hors claude.ai, l'application installée fonctionne aussi hors connexion.
if (import.meta.env.PROD && !(window as any).claude && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const link = document.createElement('link')
  link.rel = 'manifest'
  link.href = 'manifest.webmanifest'
  document.head.append(link)
  navigator.serviceWorker.register('sw.js').catch(() => {})
}
