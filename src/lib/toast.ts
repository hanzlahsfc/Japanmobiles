// Minimal DOM toast — no React state needed, safe to call from any handler.
export function toast(message: string, ms = 4000) {
  if (typeof document === 'undefined') return
  const el = document.createElement('div')
  el.setAttribute('role', 'status')
  el.className =
    'animate-toast fixed left-1/2 -translate-x-1/2 bottom-24 z-[60] max-w-[90vw] rounded-xl bg-gray-900 text-white text-sm font-semibold px-4 py-3 shadow-lg text-center'
  el.textContent = message
  document.body.appendChild(el)
  setTimeout(() => el.remove(), ms)
}
