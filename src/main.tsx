import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App'
import HydrationGate from './components/HydrationGate'
import { initSync } from './lib/sync'

initSync()

// Surface fatal errors on screen instead of a silent white page
window.addEventListener('error', (e) => {
  const el = document.getElementById('root')
  if (el && !el.hasChildNodes()) {
    el.innerHTML = `<div style="padding:24px;font-family:sans-serif"><h2>Something went wrong</h2><pre style="white-space:pre-wrap;color:#b91c1c">${String(e.message)}\n${String(e.error?.stack || '')}</pre></div>`
  }
})
window.addEventListener('unhandledrejection', (e) => {
  console.error('unhandled rejection', e.reason)
})

// Register SW at module level — must run even if React crashes, otherwise
// a broken deploy can never self-update and users stay white-screened forever.
const updateSW = registerSW({
  onNeedRefresh: () => {
    // apply the waiting SW once; guard against reload loops
    if (sessionStorage.getItem('sw-reloaded')) return
    sessionStorage.setItem('sw-reloaded', '1')
    window.location.reload()
  },
  onRegisteredSW: (_url, r) => {
    r?.update()
    const onVis = () => document.visibilityState === 'visible' && r?.update()
    document.addEventListener('visibilitychange', onVis)
  },
})
void updateSW
// clear the reload guard shortly after a successful boot so future updates work
setTimeout(() => sessionStorage.removeItem('sw-reloaded'), 10000)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HydrationGate>
      <App />
    </HydrationGate>
  </StrictMode>,
)
