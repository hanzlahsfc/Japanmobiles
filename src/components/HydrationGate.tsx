import { useEffect, useState, type ReactNode } from 'react'
import { useStore } from '../store'

function Splash() {
  return (
    <div className="min-h-dvh grid place-items-center" style={{ background: 'linear-gradient(160deg, #17807d, #0f5f5d)' }}>
      <div className="text-center">
        <div className="w-20 h-20 mx-auto rounded-[24px] bg-[#d4f56b] grid place-items-center animate-pulse shadow-2xl mb-4">
          <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#14161a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8M8 11h8M8 15h5"/>
          </svg>
        </div>
        <div className="text-white/80 text-sm font-bold tracking-wide">Japan Mobiles &amp; Accessories</div>
      </div>
    </div>
  )
}

export default function HydrationGate({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(() => useStore.persist.hasHydrated())
  useEffect(() => {
    if (hydrated) return
    const unsub = useStore.persist.onFinishHydration(() => setHydrated(true))
    // safety: never hang on splash if hydration fails
    const t = setTimeout(() => setHydrated(true), 4000)
    return () => { unsub(); clearTimeout(t) }
  }, [hydrated])
  return hydrated ? <>{children}</> : <Splash />
}
