import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { paymentOptions } from '../lib/payment'
import type { Bill } from '../types'

export default function CheckoutSheet({
  open,
  subtotal,
  onClose,
  onDone,
}: {
  open: boolean
  subtotal: number
  onClose: () => void
  onDone: (bill: Bill) => void
}) {
  const { t } = useLang()
  const settings = useStore((s) => s.settings)
  const checkout = useStore((s) => s.checkout)
  const billSeq = useStore((s) => s.billSeq)
  const cartLen = useStore((s) => s.cart.length)

  const [discountType, setDiscountType] = useState<'none' | 'pct' | 'flat'>('none')
  const [discountValue, setDiscountValue] = useState(0)
  const [customer, setCustomer] = useState('')
  const [payMethod, setPayMethod] = useState<'cash' | 'qr' | 'credit'>('cash')
  const [cashReceived, setCashReceived] = useState('')
  const [selectedPayOptId, setSelectedPayOptId] = useState<string | null>(null)
  const [qrState, setQrState] = useState<{ payload: string; img: string; error: string } | null>(null)
  const [genMode, setGenMode] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const discountAmount = useMemo(() => {
    const val = Math.max(0, discountValue)
    if (discountType === 'pct') return (subtotal * Math.min(100, val)) / 100
    if (discountType === 'flat') return val
    return 0
  }, [discountType, discountValue, subtotal])
  const total = Math.max(0, Math.round((subtotal - Math.min(discountAmount, subtotal)) * 100) / 100)

  const payOpts = useMemo(() => paymentOptions(settings, total, billSeq), [settings, total, billSeq])
  const activePayOpt = useMemo(
    () => (selectedPayOptId ? payOpts.find((o) => o.id === selectedPayOptId) ?? null : null),
    [payOpts, selectedPayOptId],
  )
  const activePayload = open && payMethod === 'qr' && activePayOpt ? activePayOpt.payload : null

  useEffect(() => {
    if (!activePayload) return
    let cancelled = false
    QRCode.toDataURL(activePayload, { width: 320, margin: 1 })
      .then((url) => {
        if (!cancelled) setQrState({ payload: activePayload, img: url, error: '' })
      })
      .catch((err) => {
        if (!cancelled) {
          setQrState({
            payload: activePayload,
            img: '',
            error: err instanceof Error ? err.message : 'Failed to generate QR code',
          })
        }
      })
    return () => { cancelled = true }
  }, [activePayload])

  const qrMatched = activePayload !== null && qrState?.payload === activePayload
  const qrBusy = activePayload !== null && !qrMatched
  const qrImg = qrMatched ? qrState.img : ''
  const qrError = qrMatched ? qrState.error : ''

  if (!open) return null

  const finish = (method: 'cash' | 'qr' | 'credit') => {
    if (submitting || cartLen === 0) return
    setSubmitting(true)
    const bill = checkout(method, discountType, discountValue, customer || undefined)
    onDone(bill)
  }

  const parsedCash = parseFloat(cashReceived)
  const change = payMethod === 'cash' && Number.isFinite(parsedCash) ? Math.round((parsedCash - total) * 100) / 100 : 0

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-card w-full max-w-lg rounded-t-2xl sm:rounded-2xl p-5 animate-slide-up max-h-[92dvh] overflow-y-auto">
        <h2 className="text-lg font-bold mb-3">{t('charge')}</h2>

        <div className="flex justify-between text-sm mb-1">
          <span className="text-muted-foreground">{t('subtotal')}</span>
          <span className="font-semibold">Rs {subtotal.toLocaleString('en-PK')}</span>
        </div>

        <div className="flex gap-2 my-3">
          <select
            value={discountType}
            onChange={(e) => {
              const next = e.target.value as typeof discountType
              setDiscountType(next)
              if (next === 'none') setDiscountValue(0)
            }}
            className="border border-border rounded-xl px-3 py-2.5 text-sm bg-card focus:outline-none focus:ring-2 focus:ring-primary"
            aria-label={t('discount')}
          >
            <option value="none">{t('discount')}: {t('discountNone')}</option>
            <option value="pct">{t('discount')} %</option>
            <option value="flat">{t('discount')} Rs</option>
          </select>
          {discountType !== 'none' && (
            <input
              type="number" inputMode="decimal" min="0" max={discountType === 'pct' ? 100 : undefined} step="any" autoFocus
              value={discountValue || ''}
              onChange={(e) => {
                const raw = Math.max(0, parseFloat(e.target.value) || 0)
                setDiscountValue(discountType === 'pct' ? Math.min(100, raw) : raw)
              }}
              placeholder={discountType === 'pct' ? 'e.g. 10' : 'Rs'}
              className="flex-1 border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          )}
        </div>
        {discountAmount > 0 && (
          <div className="flex justify-between text-sm text-primary font-medium mb-1">
            <span>{t('discount')}</span>
            <span>-Rs {Math.min(Math.round(discountAmount * 100) / 100, subtotal).toLocaleString('en-PK')}</span>
          </div>
        )}

        <div className="flex justify-between items-baseline border-t border-border pt-2 mt-2 mb-4">
          <span className="font-bold text-lg">{t('total')}</span>
          <span className="font-bold text-2xl text-primary">Rs {total.toLocaleString('en-PK')}</span>
        </div>

        <input
          value={customer}
          onChange={(e) => setCustomer(e.target.value)}
          placeholder={t('customer')}
          className="w-full border border-border rounded-xl px-3 py-3 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-primary"
        />

        {/* payment method */}
        <div className="grid grid-cols-3 gap-2 mb-4">
          {(['cash', 'qr', 'credit'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setPayMethod(m)}
              className={`py-3 rounded-xl font-semibold text-sm cursor-pointer border-2 transition-colors ${
                payMethod === m ? 'border-primary bg-primary/10 text-secondary' : 'border-border text-muted-foreground'
              }`}
            >
              {m === 'cash' ? t('payCash') : m === 'qr' ? t('payQr') : t('payCredit')}
            </button>
          ))}
        </div>

        {payMethod === 'cash' && (
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1">{t('cashReceived')}</label>
            <input
              type="number" inputMode="decimal" min="0" step="any"
              value={cashReceived}
              onChange={(e) => setCashReceived(e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {change > 0 && (
              <div className="text-sm text-primary font-semibold mt-1">{t('change')}: Rs {change.toLocaleString('en-PK')}</div>
            )}
          </div>
        )}

        {payMethod === 'qr' && (
          <div className="mb-4 space-y-3">
            {settings.qrImage && !genMode ? (
              <div className="bg-white rounded-2xl border border-border p-4 text-center animate-pop shadow-sm">
                <img src={settings.qrImage} alt={t('paymentQr')} className="mx-auto w-52 h-52 object-contain" />
                <div className="mt-2 text-lg font-extrabold text-primary">
                  Rs {total.toLocaleString('en-PK')}
                </div>
                <div className="text-xs text-muted-foreground">{t('scanToPay')}</div>
                {payOpts.length > 0 && (
                  <button type="button" onClick={() => setGenMode(true)} className="mt-2 text-xs text-primary font-semibold cursor-pointer underline">
                    {t('useGeneratedQr')}
                  </button>
                )}
                <button type="button" onClick={() => finish('qr')} disabled={submitting} className="mt-3 w-full py-3.5 rounded-xl bg-accent text-secondary font-extrabold cursor-pointer">
                  {t('paymentDone')}
                </button>
              </div>
            ) : payOpts.length === 0 ? (
              <div className="bg-muted rounded-xl p-4 text-center space-y-3">
                <p className="text-sm text-muted-foreground">
                  {t('paymentQr')} · Configure your QR image or JazzCash/Easypaisa/Bank details in {t('settings')}.
                </p>
                <button type="button" onClick={() => finish('qr')} disabled={submitting} className="w-full py-3 rounded-xl bg-accent text-secondary font-bold cursor-pointer">
                  {t('paymentDone')} · Rs {total.toLocaleString('en-PK')}
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {payOpts.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setSelectedPayOptId(o.id)}
                      className={`border rounded-xl p-3 text-start cursor-pointer transition-colors ${
                        selectedPayOptId === o.id ? 'border-primary bg-primary/5' : 'border-border hover:border-primary'
                      }`}
                    >
                      <div className="font-semibold text-sm">{o.label}</div>
                      <div className="text-xs text-muted-foreground truncate">{o.detail}</div>
                    </button>
                  ))}
                </div>
                {settings.qrImage && (
                  <button
                    type="button"
                    onClick={() => { setGenMode(false); setSelectedPayOptId(null) }}
                    className="text-xs text-primary font-semibold cursor-pointer underline"
                  >
                    {t('useUploadedQr')}
                  </button>
                )}
                {qrBusy && <div className="text-xs text-muted-foreground text-center py-4">Generating QR…</div>}
                {qrError && <div className="text-xs text-destructive text-center py-2">{qrError}</div>}
                {activePayOpt && qrImg && !qrBusy && (
                  <div className="bg-muted rounded-xl p-4 text-center animate-pop">
                    <img src={qrImg} alt="Payment QR" className="mx-auto w-56 h-56 rounded-lg bg-white p-1" />
                    <div className="text-xs break-all text-muted-foreground mt-2">
                      {activePayOpt.payload.length > 80 ? `${activePayOpt.payload.slice(0, 80)}…` : activePayOpt.payload}
                    </div>
                    <button type="button" onClick={() => finish('qr')} disabled={submitting} className="mt-3 w-full py-3 rounded-xl bg-accent text-secondary font-bold cursor-pointer">
                      {t('paymentDone')}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 py-3.5 rounded-xl border border-border font-semibold cursor-pointer">
            {t('cancel')}
          </button>
          {payMethod !== 'qr' && (
            <button
              type="button"
              onClick={() => finish(payMethod)}
              disabled={submitting || cartLen === 0}
              className="flex-1 py-3.5 rounded-xl bg-accent text-secondary font-bold cursor-pointer"
            >
              {t('save')} · Rs {total.toLocaleString('en-PK')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
