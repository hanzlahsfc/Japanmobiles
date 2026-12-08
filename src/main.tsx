import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App'
import HydrationGate from './components/HydrationGate'
import { initSync } from './lib/sync'

initSync()

// Load the Oxford wordmark font up front so canvas label previews don't fall
// back to Georgia on the first print.
void document.fonts?.load('16px "Oxford"')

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
function showUpdate() {
  if (document.getElementById('app-update')) return
  const button = document.createElement('button')
  button.id = 'app-update'
  button.type = 'button'
  button.className = 'fixed top-3 left-1/2 -translate-x-1/2 z-[100] rounded-xl px-4 py-3 bg-primary text-white shadow-lg'
  button.textContent = document.documentElement.lang === 'ur' ? 'نیا ورژن دستیاب ہے۔ اپ ڈیٹ کریں' : 'New version available · Update now'
  button.onclick = () => window.location.reload()
  document.body.append(button)
}

registerSW({
  immediate: true,
  onNeedReload: showUpdate,
  onRegisteredSW: (_url, registration) => {
    if (!registration) return
    const check = () => {
      if (navigator.onLine && document.visibilityState === 'visible') {
        void registration.update().catch(() => { /* Retry on reconnect or foreground. */ })
      }
    }
    check()
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    window.setInterval(check, 60 * 60 * 1000)
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HydrationGate>
      <App />
    </HydrationGate>
  </StrictMode>,
)
