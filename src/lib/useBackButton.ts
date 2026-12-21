import { useEffect, useRef } from 'react'

/**
 * Makes the phone/browser back button close an open modal or overlay instead of
 * leaving the app. Pushes one history entry while active and calls onBack when
 * the user presses back; closing via UI pops that entry again.
 */
export function useBackButton(active: boolean, onBack: () => void) {
  const cb = useRef(onBack)
  cb.current = onBack
  useEffect(() => {
    if (!active || typeof window === 'undefined') return
    let pushed = false
    const onPop = () => {
      pushed = false
      cb.current()
    }
    try {
      window.history.pushState({ ...(window.history.state || {}), jmOverlay: true }, '')
      pushed = true
    } catch {
      pushed = false
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if (pushed) {
        try { window.history.back() } catch { /* ignore */ }
      }
    }
  }, [active])
}
