import { useState, type FormEvent } from 'react'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { LogoMark } from '../components/LogoMark'
import { syncEnabled } from '../lib/supabase'
import { createCloudAccount, loginCloudAccount } from '../lib/account'

export default function Auth() {
  const { t } = useLang()
  const users = useStore((s) => s.users)
  const createUser = useStore((s) => s.createUser)
  const login = useStore((s) => s.login)

  const [mode, setMode] = useState<'cloud-signin' | 'cloud-create' | 'pick' | 'create' | 'pin'>(
    syncEnabled ? 'cloud-signin' : users.length ? 'pick' : 'create',
  )
  const [selected, setSelected] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [shopName, setShopName] = useState('')
  const [username, setUsername] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const goTo = (next: 'cloud-signin' | 'cloud-create' | 'pick' | 'create' | 'pin', userId: string | null = null) => {
    setMode(next)
    setSelected(userId)
    setName('')
    setPin('')
    setPin2('')
    setShopName('')
    setUsername('')
    setError('')
  }

  const doCloudSignIn = async (e?: FormEvent) => {
    e?.preventDefault()
    if (busy) return
    if (!username.trim()) return setError('Enter your account username')
    if (!pin) return setError('Enter your PIN')
    setBusy(true)
    setError('')
    try {
      const res = await loginCloudAccount(username, pin)
      if (!res.ok) {
        setError(res.error || 'Sign-in failed')
        setPin('')
      }
    } finally {
      setBusy(false)
    }
  }

  const doCloudCreate = async (e?: FormEvent) => {
    e?.preventDefault()
    if (busy) return
    if (!shopName.trim()) return setError('Enter your shop name')
    if (!username.trim()) return setError('Choose an account username')
    if (pin.length < 4) return setError('PIN must be 4+ digits')
    if (pin !== pin2) return setError('PINs do not match')
    setBusy(true)
    setError('')
    try {
      const res = await createCloudAccount({
        username,
        shopName,
        ownerName: name.trim() || shopName.trim(),
        pin,
      })
      if (!res.ok) {
        setError(res.error || 'Could not create account')
        setPin('')
        setPin2('')
      }
    } finally {
      setBusy(false)
    }
  }

  const doLogin = async (e?: FormEvent) => {
    e?.preventDefault()
    if (busy) return
    if (!selected) return setError('Select a user first')
    if (!pin) return setError('Enter your PIN')
    setBusy(true)
    setError('')
    try {
      if (await login(selected, pin)) return
      setError('Wrong PIN')
      setPin('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed')
    } finally {
      setBusy(false)
    }
  }

  const doCreate = async (e?: FormEvent) => {
    e?.preventDefault()
    if (busy) return
    if (!name.trim()) return setError('Enter your name')
    if (pin.length < 4) return setError('PIN must be 4+ digits')
    if (pin !== pin2) return setError('PINs do not match')
    setBusy(true)
    setError('')
    try {
      const u = await createUser(name, pin, users.length === 0 ? 'owner' : 'staff')
      const ok = await login(u.id, pin)
      if (!ok) setError('Account created, but automatic sign-in failed. Please try signing in.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  const field = 'w-full border border-border rounded-2xl px-4 py-3.5 text-base mb-3 focus:outline-none focus:ring-2 focus:ring-primary'

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 relative overflow-hidden"
      style={{ background: 'linear-gradient(160deg, #17807d 0%, #0f5f5d 100%)' }}>
      <div className="blob blob-lime-mint w-[400px] h-[400px] -top-32 -end-32 opacity-70" />
      <div className="blob w-56 h-56 -bottom-20 -start-16" style={{ background: 'radial-gradient(circle, rgba(212,245,107,0.3), transparent 70%)' }} />

      <div className="w-full max-w-sm relative">
        <div className="text-center text-white mb-6">
          <div className="flex justify-center mb-3">
            <LogoMark size="lg" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-[-0.02em]">{t('appName')}</h1>
          <p className="text-teal-100/90 text-sm mt-1">{t('tagline')}</p>
        </div>

        <div className="bg-white rounded-[28px] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.3)]">
          {mode === 'cloud-signin' && (
            <form onSubmit={(e) => void doCloudSignIn(e)} className="animate-fade">
              <h2 className="text-lg font-extrabold mb-1">Sign in</h2>
              <p className="text-sm text-muted-foreground mb-4">Use the same account on every phone and tablet.</p>
              <input
                autoFocus value={username} onChange={(e) => { setUsername(e.target.value); setError('') }}
                placeholder="Account username"
                autoCapitalize="none" autoCorrect="off" spellCheck={false}
                className={field}
              />
              <input
                type="password" inputMode="numeric" value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); setError('') }}
                placeholder="PIN (4+ digits)"
                className={field}
              />
              {error && <p className="text-sm text-destructive mb-3 font-medium">{error}</p>}
              <button type="submit" disabled={busy} className="w-full py-4 rounded-2xl bg-primary text-white font-extrabold cursor-pointer shadow-lg disabled:opacity-60 active:scale-[0.98] transition-all">
                {busy ? 'Signing in...' : 'Sign in'}
              </button>
              <button type="button" onClick={() => goTo('cloud-create')} className="w-full mt-3 py-2 text-sm font-bold text-primary cursor-pointer">
                Create a new shop account
              </button>
              {users.length > 0 && (
                <button type="button" onClick={() => goTo('pick')} className="w-full mt-1 py-2 text-xs text-muted-foreground cursor-pointer">
                  Use a local account on this device
                </button>
              )}
            </form>
          )}

          {mode === 'cloud-create' && (
            <form onSubmit={(e) => void doCloudCreate(e)} className="animate-fade">
              <h2 className="text-lg font-extrabold mb-1">Create shop account</h2>
              <p className="text-sm text-muted-foreground mb-4">All devices signed into this account share the same data.</p>
              <input
                autoFocus value={shopName} onChange={(e) => { setShopName(e.target.value); setError('') }}
                placeholder="Shop name"
                className={field}
              />
              <input
                value={name} onChange={(e) => { setName(e.target.value); setError('') }}
                placeholder="Your name (optional)"
                className={field}
              />
              <input
                value={username} onChange={(e) => { setUsername(e.target.value); setError('') }}
                placeholder="Account username (e.g. japanmobiles)"
                autoCapitalize="none" autoCorrect="off" spellCheck={false}
                className={field}
              />
              <input
                type="password" inputMode="numeric" value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); setError('') }}
                placeholder="PIN (4+ digits)"
                className={field}
              />
              <input
                type="password" inputMode="numeric" value={pin2} onChange={(e) => { setPin2(e.target.value.replace(/\D/g, '').slice(0, 8)); setError('') }}
                placeholder="Confirm PIN"
                className={field}
              />
              {error && <p className="text-sm text-destructive mb-3 font-medium">{error}</p>}
              <button type="submit" disabled={busy} className="w-full py-4 rounded-2xl bg-primary text-white font-extrabold cursor-pointer shadow-lg disabled:opacity-60 active:scale-[0.98] transition-all">
                {busy ? 'Creating...' : 'Create account'}
              </button>
              <button type="button" onClick={() => goTo('cloud-signin')} className="w-full mt-3 py-2 text-sm text-muted-foreground cursor-pointer">
                Already have an account? Sign in
              </button>
            </form>
          )}

          {mode === 'create' && (
            <form onSubmit={(e) => void doCreate(e)} className="animate-fade">
              <h2 className="text-lg font-extrabold mb-1">{users.length ? 'Add user' : 'Create account'}</h2>
              <p className="text-sm text-muted-foreground mb-4">{users.length ? 'New staff account (local)' : 'Your shop account - stored on this device'}</p>
              <input
                autoFocus value={name} onChange={(e) => { setName(e.target.value); setError('') }}
                placeholder="Your name"
                className={field}
              />
              <input
                type="password" inputMode="numeric" value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); setError('') }}
                placeholder="PIN (4+ digits)"
                className={field}
              />
              <input
                type="password" inputMode="numeric" value={pin2} onChange={(e) => { setPin2(e.target.value.replace(/\D/g, '').slice(0, 8)); setError('') }}
                placeholder="Confirm PIN"
                className="w-full border border-border rounded-2xl px-4 py-3.5 text-base mb-4 focus:outline-none focus:ring-2 focus:ring-primary"
              />
              {error && <p className="text-sm text-destructive mb-3 font-medium">{error}</p>}
              <button type="submit" disabled={busy} className="w-full py-4 rounded-2xl bg-primary text-white font-extrabold cursor-pointer shadow-lg disabled:opacity-60 active:scale-[0.98] transition-all">
                {busy ? 'Creating...' : users.length ? 'Create & continue' : 'Create account'}
              </button>
              {users.length > 0 && (
                <button type="button" onClick={() => goTo('pick')} className="w-full mt-2 py-2 text-sm text-muted-foreground cursor-pointer">
                  Back
                </button>
              )}
              {syncEnabled && (
                <button type="button" onClick={() => goTo('cloud-signin')} className="w-full mt-1 py-2 text-xs text-primary font-bold cursor-pointer">
                  Sign in with cloud account
                </button>
              )}
            </form>
          )}

          {mode === 'pick' && (
            <div className="animate-fade">
              <h2 className="text-lg font-extrabold mb-4">Who&apos;s working?</h2>
              <div className="space-y-2">
                {users.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => goTo('pin', u.id)}
                    className="w-full flex items-center gap-3 border border-border rounded-2xl px-4 py-3.5 cursor-pointer hover:border-primary hover:bg-primary/5 transition-all text-start"
                  >
                    <span className="w-10 h-10 rounded-xl bg-primary/10 text-primary grid place-items-center font-extrabold">
                      {u.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="flex-1 font-bold">{u.name}</span>
                    <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground bg-muted px-2 py-1 rounded-full">{u.role}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => goTo('create')}
                className="w-full mt-3 py-2.5 rounded-2xl border border-border text-sm font-bold text-primary cursor-pointer"
              >
                + Add local user
              </button>
              {syncEnabled && (
                <button type="button" onClick={() => goTo('cloud-signin')} className="w-full mt-2 py-2 text-xs text-muted-foreground cursor-pointer">
                  Sign in with cloud account
                </button>
              )}
            </div>
          )}

          {mode === 'pin' && selected && (
            <form onSubmit={(e) => void doLogin(e)} className="animate-fade">
              <h2 className="text-lg font-extrabold mb-1">Enter PIN</h2>
              <p className="text-sm text-muted-foreground mb-4">{users.find((u) => u.id === selected)?.name}</p>
              <input
                autoFocus type="password" inputMode="numeric"
                value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="••••"
                className="w-full border border-border rounded-2xl px-4 py-4 text-center text-2xl tracking-[0.5em] font-bold mb-4 focus:outline-none focus:ring-2 focus:ring-primary"
              />
              {error && <p className="text-sm text-destructive mb-3 font-medium text-center">{error}</p>}
              <button type="submit" disabled={busy} className="w-full py-4 rounded-2xl bg-primary text-white font-extrabold cursor-pointer shadow-lg disabled:opacity-60 active:scale-[0.98] transition-all">
                {busy ? 'Signing in...' : 'Sign in'}
              </button>
              <button type="button" onClick={() => goTo('pick')} className="w-full mt-2 py-2 text-sm text-muted-foreground cursor-pointer">
                Back
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-teal-100/60 text-[11px] mt-4 font-medium">
          {syncEnabled && mode.startsWith('cloud') ? 'Cloud account - synced across all devices' : 'Local accounts - data stays on this device'}
        </p>
      </div>
    </div>
  )
}
