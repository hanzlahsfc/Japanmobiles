import { lazy, Suspense, useEffect, useState } from 'react'
import { useStore } from './store'
import { useLang } from './useLang'
import { OFFLINE_SYNC_MESSAGE, syncNow } from './lib/sync'
import { ensureCloudAccountForCurrentShop } from './lib/account'
import Barcodes from './screens/Barcodes'
import Auth from './screens/Auth'
import Ledger from './screens/Ledger'
import { Skeleton } from './components/Skeleton'
import { LogoMark } from './components/LogoMark'
import type { TKey } from './i18n'

const Receipts = lazy(() => import('./screens/Receipts'))
const Reports = lazy(() => import('./screens/Reports'))
const SettingsScreen = lazy(() => import('./screens/Settings'))

const TABS: { id: string; icon: string; key: TKey }[] = [
  { id: 'barcodes', icon: 'M3 4v16M7 4v16M10 4v16M15 4v16M18 4v16M21 4v16', key: 'barcodeHistory' },
  { id: 'receipts', icon: 'M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8M8 12h6', key: 'receipts' },
  { id: 'ledger', icon: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5A2.5 2.5 0 0 0 6.5 22H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15zM9 7h7M9 11h5', key: 'ledger' },
  { id: 'reports', icon: 'M4 19V5M4 19h16M8 16v-5M12 16V8M16 16v-3M20 16V6', key: 'reports' },
  { id: 'settings', icon: 'M10.3 4.3a1.7 1.7 0 0 1 3.4 0 1.7 1.7 0 0 0 2.6 1 1.7 1.7 0 0 1 2.4 2.4 1.7 1.7 0 0 0 1 2.6 1.7 1.7 0 0 1 0 3.4 1.7 1.7 0 0 0-1 2.6 1.7 1.7 0 0 1-2.4 2.4 1.7 1.7 0 0 0-2.6 1 1.7 1.7 0 0 1-3.4 0 1.7 1.7 0 0 0-2.6-1 1.7 1.7 0 0 1-2.4-2.4 1.7 1.7 0 0 0-1-2.6 1.7 1.7 0 0 1 0-3.4 1.7 1.7 0 0 0 1-2.6 1.7 1.7 0 0 1 2.4-2.4 1.7 1.7 0 0 0 2.6-1', key: 'settings' },
]

function Icon({ d, size = 22 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

function TabFallback() {
  return (
    <div className="px-4 pt-3 space-y-3">
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  )
}

export default function App() {
  const [tab, setTabState] = useState('barcodes')
  const lang = useStore((s) => s.settings.language)
  const { t } = useLang()
  const shopName = useStore((s) => s.settings.shopName)
  const sessionUserId = useStore((s) => s.sessionUserId)
  const resumeSession = useStore((s) => s.resumeSession)
  const syncError = useStore((s) => s.syncError)
  const syncStatus = useStore((s) => s.syncStatus)
  const clearSyncError = useStore((s) => s.clearSyncError)
  const offlineNotice = syncError === OFFLINE_SYNC_MESSAGE

  useEffect(() => { resumeSession() }, [resumeSession])

  const selectTab = (next: string) => {
    if (next === tab) return
    try { window.history.pushState({ ...(window.history.state || {}), jmTab: next }, '') } catch { /* ignore */ }
    setTabState(next)
  }

  useEffect(() => {
    try { window.history.replaceState({ ...(window.history.state || {}), jmTab: 'barcodes' }, '') } catch { /* ignore */ }
    const onPop = (event: PopStateEvent) => {
      const state = event.state as { jmTab?: string } | null
      setTabState(state && typeof state.jmTab === 'string' ? state.jmTab : 'barcodes')
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    const run = () => useStore.getState().cleanupPurchaseProducts()
    run()
    return useStore.persist.onFinishHydration?.(run)
  }, [])

  useEffect(() => {
    if (sessionUserId) void ensureCloudAccountForCurrentShop()
  }, [sessionUserId])

  useEffect(() => {
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr'
    document.documentElement.lang = lang === 'ur' ? 'ur' : 'en'
  }, [lang])

  if (!sessionUserId) return <Auth />

  return (
    <div id="app-root" className="min-h-dvh bg-background lg:ps-64">
      {/* ── Desktop sidebar ── */}
      <aside className="hidden lg:flex fixed inset-y-0 start-0 w-64 flex-col z-40"
        style={{ background: 'linear-gradient(180deg, #17807d 0%, #0f5f5d 100%)' }}>
        <div className="blob blob-lime-mint w-56 h-56 -top-16 -end-16 opacity-60" />
        <div className="p-5 relative">
          <div className="flex items-center gap-3">
            <LogoMark />
            <div className="text-white">
              <div className="font-extrabold text-lg leading-tight tracking-[-0.02em]">{shopName && shopName !== 'My Shop' ? shopName : t('appName')}</div>
              <div className="text-[11px] text-teal-100/90 font-medium">{t('tagline')}</div>
            </div>
          </div>
        </div>
        <nav className="flex-1 px-3 space-y-1.5 relative" aria-label="Main">
          {TABS.map((tb) => {
            const active = tab === tb.id
            return (
              <button
                key={tb.id}
                type="button"
                onClick={() => selectTab(tb.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold cursor-pointer transition-colors duration-150 ${
                  active ? 'bg-white text-primary shadow-lg' : 'text-white/85 hover:bg-white/10'
                }`}
              >
                <Icon d={tb.icon} size={20} />
                {t(tb.key)}
              </button>
            )
          })}
        </nav>
        <div className="p-4 relative">
          <div className="text-[10px] text-teal-100/70 text-center font-medium">{t('tagline')}</div>
        </div>
      </aside>

      {/* ── Mobile header ── */}
      <header className="lg:hidden sticky top-0 z-40 text-white px-4 pt-4 pb-5 safe-top relative overflow-hidden"
        style={{ background: 'linear-gradient(135deg, #17807d 0%, #0f5f5d 100%)' }}>
        <div className="blob blob-lime-mint w-[300px] h-[300px] -top-24 -right-20 opacity-70" />
        <div className="blob w-40 h-40 -bottom-16 -left-10" style={{ background: 'radial-gradient(circle, rgba(212,245,107,0.28), transparent 70%)' }} />
        <div className="max-w-lg mx-auto flex items-center justify-between relative">
          <div className="flex items-center gap-3">
            <LogoMark />
            <div>
              <div className="font-extrabold text-[20px] leading-tight tracking-[-0.02em]">{shopName && shopName !== 'My Shop' ? shopName : t('appName')}</div>
              <div className="text-[11px] text-teal-100/90 font-medium">{t('tagline')}</div>
            </div>
          </div>
        </div>
      </header>

      {/* ── Cloud sync error banner ── */}
      {syncError && (
        <div className="max-w-lg lg:max-w-6xl mx-auto px-4 pt-3">
          <div className={`rounded-2xl px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium ${
            offlineNotice
              ? 'bg-amber-500/10 border border-amber-500/25 text-amber-800'
              : 'bg-destructive/10 border border-destructive/20 text-destructive'
          }`}>
            <span className="flex-1">{syncError}</span>
            <button
              type="button"
              disabled={syncStatus === 'syncing'}
              onClick={() => void syncNow()}
              className={`px-2.5 py-1 rounded-lg text-white font-bold cursor-pointer shrink-0 ${
                offlineNotice ? 'bg-amber-600' : 'bg-destructive'
              }`}
            >
              {syncStatus === 'syncing' ? '…' : t('retry')}
            </button>
            <button
              type="button"
              onClick={clearSyncError}
              className={`px-2 py-1 rounded-lg font-bold cursor-pointer shrink-0 ${
                offlineNotice ? 'text-amber-700/80 hover:text-amber-900' : 'text-destructive/80 hover:text-destructive'
              }`}
              aria-label={t('dismiss')}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ── Content ── */}
      <main className="flex-1 pb-28 lg:pb-10">
        <div className="max-w-lg lg:max-w-6xl mx-auto">
          {tab === 'barcodes' && <Barcodes />}
          {tab === 'ledger' && <Ledger />}
          <Suspense fallback={<TabFallback />}>
            {tab === 'receipts' && <Receipts />}
            {tab === 'reports' && <Reports />}
            {tab === 'settings' && <SettingsScreen />}
          </Suspense>
        </div>
      </main>

      {/* ── Mobile floating pill nav ── */}
      <nav className="lg:hidden fixed bottom-4 inset-x-4 z-40" aria-label="Main">
        <div className="max-w-lg mx-auto">
          <div className="bg-white/95 backdrop-blur-md border border-border rounded-[26px] shadow-[0_12px_40px_rgba(20,22,26,0.16)] grid grid-cols-5 px-2 py-2">
            {TABS.map((tb) => {
              const active = tab === tb.id
              return (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => selectTab(tb.id)}
                  aria-current={active ? 'page' : undefined}
                  className="relative flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold cursor-pointer rounded-[18px] transition-colors duration-150"
                >
                  <span
                    className={`grid place-items-center w-11 h-7 rounded-full transition-transform duration-200 ${
                      active ? 'bg-primary text-white shadow-[0_4px_12px_rgba(23,128,125,0.4)] -translate-y-0.5' : 'text-muted-foreground'
                    }`}
                  >
                    <Icon d={tb.icon} size={20} />
                  </span>
                  <span className={active ? 'text-primary' : 'text-muted-foreground'}>{t(tb.key)}</span>
                </button>
              )
            })}
          </div>
          <div className="h-[env(safe-area-inset-bottom)]" />
        </div>
      </nav>
    </div>
  )
}
