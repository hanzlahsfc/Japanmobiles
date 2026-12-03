import { useState, type FormEvent } from 'react'
import { useStore } from '../store'
import { useLang } from '../useLang'

export default function Auth() {
  const { t } = useLang()
  const users = useStore((s) => s.users)
  const createUser = useStore((s) => s.createUser)
  const login = useStore((s) => s.login)

  const [mode, setMode] = useState<'pick' | 'create' | 'pin'>(users.length ? 'pick' : 'create')
  const [selected, setSelected] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const goTo = (next: 'pick' | 'create' | 'pin', userId: string | null = null) => {
    setMode(next)
    setSelected(userId)
    setName('')
    setPin('')
    setPin2('')
    setError('')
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

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 relative overflow-hidden"
      style={{ background: 'linear-gradient(160deg, #17807d 0%, #0f5f5d 100%)' }}>
      <div className="blob blob-lime-mint w-[400px] h-[400px] -top-32 -end-32 opacity-70" />
      <div className="blob w-56 h-56 -bottom-20 -start-16" style={{ background: 'radial-gradient(circle, rgba(212,245,107,0.3), transparent 70%)' }} />

      <div className="w-full max-w-sm relative">
        <div className="text-center text-white mb-6">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-accent grid place-items-center shadow-xl mb-3">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#14161a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8M8 11h8M8 15h5"/>
            </svg>
          </div>
          <h1 className="text-2xl font-extrabold tracking-[-0.02em]">{t('appName')}</h1>
          <p className="text-teal-100/90 text-sm mt-1">{t('tagline')}</p>
        </div>

        <div className="bg-white rounded-[28px] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.3)]">
          {mode === 'create' && (
            <form onSubmit={(e) => void doCreate(e)} className="animate-fade">
              <h2 className="text-lg font-extrabold mb-1">{users.length ? 'Add user' : 'Create account'}</h2>
              <p className="text-sm text-muted-foreground mb-4">{users.length ? 'New staff account (local)' : 'Your shop account · stored on this device'}</p>
              <input
                autoFocus value={name} onChange={(e) => { setName(e.target.value); setError('') }}
                placeholder="Your name"
                className="w-full border border-border rounded-2xl px-4 py-3.5 text-base mb-3 focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <input
                type="password" inputMode="numeric" value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); setError('') }}
                placeholder="PIN (4+ digits)"
                className="w-full border border-border rounded-2xl px-4 py-3.5 text-base mb-3 focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <input
                type="password" inputMode="numeric" value={pin2} onChange={(e) => { setPin2(e.target.value.replace(/\D/g, '').slice(0, 8)); setError('') }}
                placeholder="Confirm PIN"
                className="w-full border border-border rounded-2xl px-4 py-3.5 text-base mb-4 focus:outline-none focus:ring-2 focus:ring-primary"
              />
              {error && <p className="text-sm text-destructive mb-3 font-medium">{error}</p>}
              <button type="submit" disabled={busy} className="w-full py-4 rounded-2xl bg-primary text-white font-extrabold cursor-pointer shadow-lg disabled:opacity-60 active:scale-[0.98] transition-all">
                {busy ? 'Creating…' : users.length ? 'Create & continue' : 'Create account'}
              </button>
              {users.length > 0 && (
                <button type="button" onClick={() => goTo('pick')} className="w-full mt-2 py-2 text-sm text-muted-foreground cursor-pointer">
                  Back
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
              <button type="button" onClick={() => goTo('create')} className="w-full mt-4 py-3 rounded-2xl border-2 border-dashed border-border text-sm font-bold text-muted-foreground cursor-pointer hover:border-primary hover:text-primary">
                + Add user
              </button>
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
                {busy ? 'Signing in…' : t('billing')}
              </button>
              <button type="button" onClick={() => goTo('pick')} className="w-full mt-2 py-2 text-sm text-muted-foreground cursor-pointer">
                Back
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-teal-100/60 text-[11px] mt-4 font-medium">Local accounts · data stays on this device</p>
      </div>
    </div>
  )
}
