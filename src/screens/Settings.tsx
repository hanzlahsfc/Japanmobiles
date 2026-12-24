import { renderTag } from '../lib/tag'
import { printTag } from '../lib/labelpos'
import { connectSerial, disconnectSerial, serialConnected, serialSupported } from '../lib/labelSerial'
import TagEditor from '../components/TagEditor'
import { memo, useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useStore } from '../store'
import { useLang } from '../useLang'
import type { Settings } from '../types'
import { connectPrinter, disconnectPrinter, printLines, usbDeviceName, usbSupported } from '../lib/escpos'
import { btDeviceName, btPrintLines, btSupported, connectBtPrinter, disconnectBtPrinter, onBtDisconnect } from '../lib/blepos'
import { isAndroidBrowser, isIOS } from '../lib/printer'
import { syncEnabled } from '../lib/supabase'
import { OFFLINE_SYNC_MESSAGE, resetShopData, switchShopId, syncNow } from '../lib/sync'
import { formatBillDate } from '../lib/bill'
import { getDevice, setDeviceName } from '../lib/device'

const SettingsField = memo(function SettingsField({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
}) {
  return (
    <div className="mb-3">
      <label className="block text-sm font-medium mb-1">{label}</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full border border-border rounded-xl px-3 py-3 text-sm bg-card focus:outline-none focus:ring-2 focus:ring-primary"
      />
    </div>
  )
})

export default function SettingsScreen() {
  const { t } = useLang()
  const settings = useStore((s) => s.settings)
  const updateSettings = useStore((s) => s.updateSettings)
  const importAll = useStore((s) => s.importAll)
  const users = useStore((s) => s.users)
  const sessionUserId = useStore((s) => s.sessionUserId)
  const logout = useStore((s) => s.logout)
  const syncStatus = useStore((s) => s.syncStatus)
  const syncError = useStore((s) => s.syncError)
  const lastSyncedAt = useStore((s) => s.lastSyncedAt)
  const demoMode = useStore((s) => s.demoMode)

  const fileRef = useRef<HTMLInputElement>(null)
  const fileLogoRef = useRef<HTMLInputElement>(null)

  const [printerName, setPrinterName] = useState(() => usbDeviceName())
  const [btName, setBtName] = useState(() => btDeviceName())
  const [serialOpen, setSerialOpen] = useState(serialConnected)
  const output = settings.labelOutput ?? 'auto'
  const ur = settings.language === 'ur'
  const [printerBusy, setPrinterBusy] = useState(false)
  const [printerMsg, setPrinterMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [qrMsg, setQrMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [dataMsg, setDataMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [resetBusy, setResetBusy] = useState(false)

  // Cloud sync shop-id switch & copy
  const [copiedId, setCopiedId] = useState(false)
  const [copiedAccount, setCopiedAccount] = useState(false)
  const [showSwitchShop, setShowSwitchShop] = useState(false)
  const [nextShopId, setNextShopId] = useState('')
  const [syncMsg, setSyncMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [deviceName, setDeviceNameState] = useState(() => getDevice().name)

  useEffect(() => {
    return onBtDisconnect(() => setBtName(''))
  }, [])

  const setField = useCallback(
    (k: keyof Settings) => (v: string) => updateSettings({ [k]: v } as Partial<Settings>),
    [updateSettings],
  )

  const exportData = () => {
    try {
      const s = useStore.getState()
      const data = {
        products: s.products,
        bills: s.bills,
        barcodeLog: s.barcodeLog,
        settings: s.settings,
        billSeq: s.billSeq,
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const a = document.createElement('a')
      const url = URL.createObjectURL(blob)
      a.href = url
      a.download = 'hisabok-backup.json'
      a.click()
      URL.revokeObjectURL(url)
      setDataMsg({ kind: 'ok', text: `Exported ${s.products.length} products and ${s.bills.length} bills.` })
    } catch (err) {
      setDataMsg({ kind: 'err', text: `Export failed: ${err instanceof Error ? err.message : String(err)}` })
    }
  }

  const importData = (file: File) => {
    setDataMsg(null)
    const r = new FileReader()
    r.onload = () => {
      try {
        const data = JSON.parse(String(r.result))
        if (!data || !Array.isArray(data.products) || !Array.isArray(data.bills)) {
          setDataMsg({ kind: 'err', text: 'Invalid backup file: expected products and bills arrays.' })
          return
        }
        importAll({
          products: data.products,
          bills: data.bills,
          barcodeLog: Array.isArray(data.barcodeLog) ? data.barcodeLog : undefined,
          settings: data.settings && typeof data.settings === 'object' ? data.settings : undefined,
          billSeq: typeof data.billSeq === 'number' ? data.billSeq : undefined,
        })
        setDataMsg({ kind: 'ok', text: `Imported ${data.products.length} products and ${data.bills.length} bills.` })
      } catch {
        setDataMsg({ kind: 'err', text: 'Could not read backup file. Please select a valid JSON export.' })
      }
    }
    r.onerror = () => {
      setDataMsg({ kind: 'err', text: 'Failed to read the selected file.' })
    }
    r.readAsText(file)
  }

  const handleImageUpload = (file: File, key: 'qrImage' | 'shopLogo', okMsg: string, errMsg: string) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        const maxSide = key === 'shopLogo' ? 400 : 800
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
        canvas.width = Math.max(1, Math.round(img.width * scale))
        canvas.height = Math.max(1, Math.round(img.height * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas unavailable')
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        updateSettings({ [key]: canvas.toDataURL('image/png') })
        setQrMsg({ kind: 'ok', text: okMsg })
      } catch (err) {
        setQrMsg({ kind: 'err', text: err instanceof Error ? err.message : errMsg })
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      setQrMsg({ kind: 'err', text: 'Could not load that image. Please choose a PNG or JPG file.' })
    }
    img.src = url
  }

  const handleLogoUpload = (file: File) => {
    setQrMsg(null)
    handleImageUpload(file, 'shopLogo', 'Shop logo saved.', 'Failed to process logo image.')
  }

  const handleCopyShopId = async () => {
    if (!settings.shopId) return
    try {
      await navigator.clipboard.writeText(settings.shopId)
      setCopiedId(true)
      setTimeout(() => setCopiedId(false), 1800)
    } catch {
      setSyncMsg({ kind: 'err', text: 'Could not copy to clipboard — copy the ID manually.' })
    }
  }

  const handleCopyAccount = async () => {
    if (!settings.cloudAccount) return
    try {
      await navigator.clipboard.writeText(settings.cloudAccount)
      setCopiedAccount(true)
      setTimeout(() => setCopiedAccount(false), 1800)
    } catch {
      setSyncMsg({ kind: 'err', text: 'Could not copy to clipboard — copy the username manually.' })
    }
  }

  const handleSwitchShop = async (e: FormEvent) => {
    e.preventDefault()
    if (!nextShopId.trim()) return
    setSyncMsg(null)
    const res = await switchShopId(nextShopId)
    if (res.ok) {
      setShowSwitchShop(false)
      setNextShopId('')
      setSyncMsg({ kind: 'ok', text: 'Connected to shop and loaded cloud data.' })
    } else if (res.error) {
      setSyncMsg({ kind: 'err', text: res.error })
    }
  }

  const handleManualSync = async () => {
    setSyncMsg(null)
    const res = await syncNow()
    if (res.ok) {
      setSyncMsg({ kind: 'ok', text: demoMode ? t('syncPausedDemo') : t('synced') })
    } else if (res.error) {
      setSyncMsg({ kind: 'err', text: res.error })
    }
  }

  const handleResetAll = async () => {
    if (resetBusy) return
    if (!confirm(t('confirmReset'))) return
    setResetBusy(true)
    setDataMsg(null)
    const res = await resetShopData()
    setResetBusy(false)
    if (!res.ok && res.error) {
      setDataMsg({ kind: 'err', text: `Local data cleared, but cloud reset failed: ${res.error}` })
    }
  }

  const me = users.find((u) => u.id === sessionUserId)
  const offlineSyncIssue = syncError === OFFLINE_SYNC_MESSAGE
  const offlineSyncMsg = syncMsg?.kind === 'err' && syncMsg.text === OFFLINE_SYNC_MESSAGE

  const syncBadgeLabel =
    syncStatus === 'syncing'
      ? t('syncing')
      : syncStatus === 'synced'
        ? t('synced')
        : syncStatus === 'paused'
          ? t('syncPausedDemo')
          : syncStatus === 'error'
            ? 'Error'
            : syncEnabled
              ? 'Ready'
              : t('syncLocalOnly')

  const syncBadgeClass =
    syncStatus === 'synced'
      ? 'bg-primary/15 text-primary'
      : syncStatus === 'error'
        ? offlineSyncIssue
          ? 'bg-amber-500/15 text-amber-700'
          : 'bg-destructive/15 text-destructive'
        : syncStatus === 'syncing'
          ? 'bg-amber-500/15 text-amber-700'
          : 'bg-muted text-muted-foreground'

  return (
    <div className="px-4 pt-3 pb-6">
      <section className="card-ios p-4 mb-4">
        <h3 className="font-bold mb-3">{t('shopName')}</h3>
        <SettingsField label={t('shopName')} value={settings.shopName} onChange={setField('shopName')} />
        <SettingsField label={t('phone')} value={settings.phone} onChange={setField('phone')} />
        <SettingsField label={t('address')} value={settings.address} onChange={setField('address')} />
        <SettingsField label={t('footerNote')} value={settings.footer} onChange={setField('footer')} />

        <div className="mt-4 pt-4 border-t border-border">
          <div className="text-sm font-bold mb-2">{t('receiptTemplate')}</div>
          <div className="flex items-center gap-3 mb-3">
            {settings.shopLogo ? (
              <>
                <img src={settings.shopLogo} alt="Shop logo" className="w-14 h-14 rounded-xl border border-border object-contain bg-white p-1" />
                <div className="flex flex-col gap-1.5">
                  <button type="button" onClick={() => fileLogoRef.current?.click()} className="px-3 py-1.5 rounded-lg bg-muted text-xs font-semibold cursor-pointer">{t('edit')}</button>
                  <button type="button" onClick={() => { updateSettings({ shopLogo: '' }); setQrMsg(null) }} className="px-3 py-1.5 rounded-lg text-destructive text-xs font-semibold cursor-pointer">{t('delete')}</button>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => fileLogoRef.current?.click()}
                className="flex-1 py-3 rounded-xl border-2 border-dashed border-border text-xs font-semibold text-muted-foreground cursor-pointer hover:border-primary"
              >
                {t('uploadLogo')}
              </button>
            )}
            <input
              ref={fileLogoRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) handleLogoUpload(file)
                e.target.value = ''
              }}
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={settings.receiptShowLogo}
              onChange={(e) => updateSettings({ receiptShowLogo: e.target.checked })}
              className="w-4 h-4 accent-primary"
            />
            {t('showLogoOnReceipt')}
          </label>
        </div>

        <div className="mt-4 pt-4 border-t border-border">
          <div className="text-sm font-bold mb-2">{t('labelTemplate')}</div>
          <div className="mb-3">
            <label className="block text-xs font-medium text-muted-foreground mb-1">{t('labelSize')}</label>
            <select
              value={settings.labelSize}
              onChange={(e) => updateSettings({ labelSize: e.target.value as 'medium' })}
              className="w-full border border-border rounded-xl px-3 py-2.5 text-sm bg-card"
            >
              <option value="medium">{t('labelMedium')}</option>
            </select>
            <p className="text-[11px] text-muted-foreground mt-1">
              {ur ? 'دکان کا پرنٹر 50×30 ملی میٹر لیبل استعمال کرتا ہے۔' : 'The shop printer uses 50×30 mm labels.'}
            </p>
          </div>
          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={settings.labelShowPrice}
              onChange={(e) => updateSettings({ labelShowPrice: e.target.checked })}
              className="w-4 h-4 accent-primary"
            />
            {t('showPriceOnLabel')}
          </label>
          <TagEditor />
          {qrMsg && <p role="status">{qrMsg.text}</p>}
        </div>
      </section>



      {/* Payment reminders & bank details */}
      <section className="card-ios p-4 mb-4">
        <h3 className="font-bold mb-1">{ur ? 'ادائیگی کی یاد دہانی' : 'Payment reminder'}</h3>
        <p className="text-xs text-muted-foreground mb-3">
          {ur ? 'یہ نمبر رسید پر اور یاد دہانی کارڈ پر دکھائے جاتے ہیں۔' : 'These numbers print on receipts and reminder cards.'}
        </p>
        <SettingsField
          label={ur ? 'یاد دہانی کے نمبر (کاما یا نئی سطر سے الگ کریں)' : 'Reminder numbers (comma or newline separated)'}
          value={settings.reminderPhones}
          onChange={setField('reminderPhones')}
        />
        <SettingsField label={ur ? 'بینک کا نام' : 'Bank name'} value={settings.bankName} onChange={setField('bankName')} />
        <SettingsField label={ur ? 'بینک اکاؤنٹ نمبر' : 'Bank account number'} value={settings.bankIban} onChange={setField('bankIban')} />
        <SettingsField label={ur ? 'اکاؤنٹ ٹائٹل' : 'Account title'} value={settings.bankTitle} onChange={setField('bankTitle')} />
      </section>

      {/* This device — local only, never synced */}
      <section className="card-ios p-4 mb-4">
        <h3 className="font-bold mb-1">{ur ? 'یہ موبائل' : 'This device'}</h3>
        <p className="text-xs text-muted-foreground mb-3">
          {ur ? 'لیجر انٹریز میں نظر آئے گا کہ کون سا موبائل استعمال ہوا۔ یہ نام صرف اسی فون پر رہتا ہے۔' : 'Ledger entries show which phone made them. This name stays on this phone only.'}
        </p>
        <SettingsField
          label={ur ? 'اس موبائل کا نام (مثلاً موبائل 1)' : 'This phone’s name (e.g. Mobile 1)'}
          value={deviceName}
          placeholder={ur ? 'موبائل 1' : 'Mobile 1'}
          onChange={(v) => { setDeviceNameState(v); setDeviceName(v) }}
        />
      </section>

      <section className="card-ios p-4 mb-4">
        <h3 className="font-bold mb-3">{t('language')}</h3>
        <div className="grid grid-cols-2 gap-2">
          {(['en', 'ur'] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => updateSettings({ language: l })}
              className={`py-3 rounded-xl font-semibold cursor-pointer border-2 ${
                settings.language === l ? 'border-primary bg-primary/10 text-secondary' : 'border-border text-muted-foreground'
              }`}
            >
              {l === 'en' ? t('english') : t('urdu')}
            </button>
          ))}
        </div>
      </section>

      {/* Cloud Sync (Supabase) */}
      <section className="card-ios p-4 mb-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="font-bold">{t('cloudSync')}</h3>
          <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${syncBadgeClass}`}>
            {syncBadgeLabel}
          </span>
        </div>
        {lastSyncedAt && syncEnabled && (
          <p className="text-xs text-muted-foreground mb-2">Last synced: {formatBillDate(lastSyncedAt)}</p>
        )}
        {syncError && (
          <p className={`text-xs rounded-xl p-2.5 mb-3 font-medium ${
            offlineSyncIssue ? 'text-amber-800 bg-amber-500/10' : 'text-destructive bg-destructive/10'
          }`}>{syncError}</p>
        )}
        {syncMsg && !syncError && (
          <p className={`text-xs mb-3 font-medium ${
            offlineSyncMsg ? 'text-amber-800' : syncMsg.kind === 'err' ? 'text-destructive' : 'text-primary'
          }`}>{syncMsg.text}</p>
        )}
        {syncEnabled && (
          <>
            {settings.cloudAccount && (
              <div className="mb-3 rounded-xl bg-primary/10 px-3 py-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-primary mb-1">Account username</div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-sm font-bold bg-white/70 rounded-lg px-3 py-2 truncate select-all">
                    {settings.cloudAccount}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyAccount()}
                    className="px-3 py-2 rounded-lg bg-white text-xs font-bold text-primary cursor-pointer"
                  >
                    {copiedAccount ? t('copied') : t('copy')}
                  </button>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1.5">
                  Sign in on any other phone or tablet with this username and your PIN to open the same shop account.
                </p>
              </div>
            )}
            <div className="mb-3">
              <div className="text-xs font-medium text-muted-foreground mb-1">{t('shopId')}</div>
              <div className="flex items-center gap-2">
                <code className="flex-1 text-xs bg-muted rounded-xl px-3 py-2.5 truncate select-all">
                  {settings.shopId || '—'}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyShopId()}
                  disabled={!settings.shopId}
                  className="px-3 py-2.5 rounded-xl bg-muted text-xs font-bold text-primary cursor-pointer"
                >
                  {copiedId ? t('copied') : t('copy')}
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">{t('shopIdHint')}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={syncStatus === 'syncing' || demoMode}
                onClick={() => void handleManualSync()}
                className="py-2.5 rounded-xl bg-primary text-white text-sm font-semibold cursor-pointer"
              >
                {syncStatus === 'syncing' ? t('syncing') : t('syncNow')}
              </button>
              <button
                type="button"
                onClick={() => { setShowSwitchShop((v) => !v); setSyncMsg(null) }}
                className="py-2.5 rounded-xl border border-border text-sm font-semibold cursor-pointer"
              >
                {t('connectShop')}
              </button>
            </div>
            {showSwitchShop && (
              <form onSubmit={(e) => void handleSwitchShop(e)} className="mt-3 pt-3 border-t border-border flex gap-2">
                <input
                  value={nextShopId}
                  onChange={(e) => setNextShopId(e.target.value)}
                  placeholder="Paste existing Shop ID…"
                  className="flex-1 border border-border rounded-xl px-3 py-2.5 text-xs bg-card focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <button
                  type="submit"
                  disabled={!nextShopId.trim() || syncStatus === 'syncing'}
                  className="px-4 rounded-xl bg-secondary text-white text-xs font-bold cursor-pointer"
                >
                  {t('save')}
                </button>
              </form>
            )}
          </>
        )}
      </section>

      <section className="card-ios p-4 mb-4">
        <h3 className="font-bold mb-1">{t('printer')}</h3>
        <p className="text-xs text-muted-foreground mb-3">{t('printerHint')}</p>
        <label className="block text-sm font-semibold mb-3">
          {ur ? 'بارکوڈ لیبل پرنٹر' : 'Barcode label printer'}
          <select className="mt-1 block w-full border border-border rounded-xl p-2 bg-card" value={output}
            disabled={printerBusy}
            onChange={e => { updateSettings({ labelOutput: e.target.value as Settings['labelOutput'] }); setPrinterMsg(null) }}>
            <option value="auto">{ur ? 'خودکار' : isAndroidBrowser() ? 'Automatic · Bluetooth on Android' : 'Automatic (ESC/POS)'}</option>
            <option value="driver">Speed-X SP-690UB · {ur ? isAndroidBrowser() ? 'ایپ کے ذریعے بلوٹوتھ' : 'سسٹم پرنٹ ڈائیلاگ' : isAndroidBrowser() ? 'Bluetooth direct on Android' : 'System print dialog / driver'}</option>
            {usbSupported && <option value="speedx-usb">Speed-X SP-690UB · USB (TSPL)</option>}
            {btSupported && <option value="speedx-ble">Speed-X SP-690UB · Bluetooth LE (TSPL)</option>}
            {serialSupported && <option value="speedx-serial">Speed-X SP-690UB · Bluetooth Classic (TSPL)</option>}
          </select>
        </label>
        {isIOS() && !btSupported && (
          <p className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900">
            {ur
              ? 'آئی فون سفاری میں براہِ راست بلوٹوتھ پرنٹنگ دستیاب نہیں۔ لیبل پرنٹ کرنے کے لیے ایپ کو Bluefy میں کھولیں، یا سسٹم پرنٹ ڈائیلاگ استعمال کریں۔'
              : <>iPhone Safari can’t print to Bluetooth directly. Open this app in <a href="https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055" target="_blank" rel="noopener noreferrer" className="font-bold underline">Bluefy</a> to use the Bluetooth printer, or use the system print dialog.</>}
          </p>
        )}
        {output === 'driver' && !isAndroidBrowser() && !isIOS() && <p className="mb-3 text-xs">{ur ? 'پرنٹر کا ڈرائیور انسٹال کریں۔ بارکوڈ سے لیبل پرنٹ کرتے وقت Speed-X اور درست کاغذ کا سائز منتخب کریں۔' : 'Install the Speed-X printer driver, then choose the SP-690UB and the matching paper size in the barcode print dialog. Use 100% scale.'}</p>}
        {output === 'speedx-serial' && <div className="mb-3">
          <p className="text-xs mb-2">{ur ? 'پہلے کمپیوٹر کی بلوٹوتھ سیٹنگز میں پرنٹر پیئر کریں۔' : 'Pair the printer in your computer’s Bluetooth settings, then select its serial port.'}</p>
          <button type="button" disabled={printerBusy} className="bg-muted px-3 py-2 rounded-lg text-sm" onClick={async () => {
            setPrinterBusy(true)
            try {
              if (serialConnected()) await disconnectSerial()
              else await connectSerial()
              setSerialOpen(serialConnected())
              setPrinterMsg(null)
            } catch (err) { setPrinterMsg({ kind: 'err', text: String(err) }) }
            finally { setPrinterBusy(false) }
          }}>{serialOpen && serialConnected() ? t('disconnectPrinter') : t('connectBtPrinter')}</button>
        </div>}
        {output.startsWith('speedx-') && <button type="button" disabled={printerBusy}
          className="mb-3 bg-primary text-white px-3 py-2 rounded-lg text-sm"
          onClick={async () => {
            setPrinterBusy(true)
            try {
              await printTag(renderTag({ name: 'SP-690UB', price: 0, barcode: 'TEST690' }, settings), output)
              setPrinterMsg({ kind: 'ok', text: ur ? 'ٹیسٹ لیبل بھیج دیا گیا۔' : 'Test label sent. Scan it to check for TEST690.' })
            } catch (err) { setPrinterMsg({ kind: 'err', text: String(err) }) }
            finally { setPrinterBusy(false); setSerialOpen(serialConnected()) }
          }}>{ur ? 'ٹیسٹ لیبل پرنٹ کریں' : 'Print test label'}</button>}
        {usbSupported ? (
          <div className="flex items-center gap-2">
            {printerName ? (
              <>
                <span className="flex-1 text-sm font-semibold text-primary">● {printerName}</span>
                <button
                  type="button"
                  disabled={printerBusy}
                  onClick={async () => {
                    setPrinterBusy(true)
                    setPrinterMsg(null)
                    try {
                      await disconnectPrinter()
                      setPrinterName('')
                    } catch (e) {
                      setPrinterMsg({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
                    } finally {
                      setPrinterBusy(false)
                    }
                  }}
                  className="px-3 py-2 rounded-lg border border-border text-sm font-semibold cursor-pointer"
                >
                  {t('disconnectPrinter')}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={printerBusy}
                onClick={async () => {
                  setPrinterBusy(true)
                  setPrinterMsg(null)
                  try {
                    const name = await connectPrinter(output === 'speedx-usb')
                    setPrinterName(name)
                    setPrinterMsg({ kind: 'ok', text: `Connected to ${name}.` })
                  } catch (e) {
                    setPrinterMsg({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
                  } finally {
                    setPrinterBusy(false)
                  }
                }}
                className="flex-1 py-3 rounded-xl bg-secondary text-white text-sm font-bold cursor-pointer"
              >
                {printerBusy ? '…' : t('connectPrinter')}
              </button>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground bg-muted rounded-xl p-3">{t('printerUnsupported')}</p>
        )}
        {printerName && output !== 'speedx-usb' && (
          <button
            type="button"
            disabled={printerBusy}
            onClick={async () => {
              setPrinterBusy(true)
              setPrinterMsg(null)
              try {
                await printLines([
                  settings.shopName || 'Hisabok',
                  '--------------------------------',
                  'TEST PRINT OK',
                  new Date().toLocaleString(),
                  '--------------------------------',
                ])
                setPrinterMsg({ kind: 'ok', text: 'USB test receipt sent.' })
              } catch (e) {
                setPrinterMsg({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
              } finally {
                setPrinterBusy(false)
              }
            }}
            className="mt-2 w-full py-2.5 rounded-xl bg-primary text-white text-sm font-semibold cursor-pointer"
          >
            {printerBusy ? '…' : t('testPrint')}
          </button>
        )}

        {/* Bluetooth printer */}
        <div className="mt-4 pt-4 border-t border-border">
          <div className="text-sm font-bold mb-1">{t('btPrinter')}</div>
          <p className="text-xs text-muted-foreground mb-2">{t('btPrinterHint')}</p>
          {btSupported ? (
            <div className="flex items-center gap-2">
              {btName ? (
                <>
                  <span className="flex-1 text-sm font-semibold text-primary">● {btName}</span>
                  <button
                    type="button"
                    disabled={printerBusy}
                    onClick={async () => {
                      setPrinterBusy(true)
                      setPrinterMsg(null)
                      try {
                        await disconnectBtPrinter()
                        setBtName('')
                      } catch (e) {
                        setPrinterMsg({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
                      } finally {
                        setPrinterBusy(false)
                      }
                    }}
                    className="px-3 py-2 rounded-lg border border-border text-sm font-semibold cursor-pointer"
                  >
                    {t('disconnectPrinter')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={printerBusy}
                  onClick={async () => {
                    setPrinterBusy(true)
                    setPrinterMsg(null)
                    try {
                      const name = await connectBtPrinter()
                      setBtName(name)
                      setPrinterMsg({ kind: 'ok', text: `Connected to ${name}.` })
                    } catch (e) {
                      setPrinterMsg({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
                    } finally {
                      setPrinterBusy(false)
                    }
                  }}
                  className="flex-1 py-3 rounded-xl bg-secondary text-white text-sm font-bold cursor-pointer"
                >
                  {printerBusy ? '…' : t('connectBtPrinter')}
                </button>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground bg-muted rounded-xl p-3">{t('btUnsupported')}</p>
          )}
          {btName && (
            <button
              type="button"
              disabled={printerBusy}
              onClick={async () => {
                setPrinterBusy(true)
                setPrinterMsg(null)
                try {
                  await btPrintLines([
                    settings.shopName || 'Hisabok',
                    '--------------------------------',
                    'TEST PRINT OK',
                    new Date().toLocaleString(),
                    '--------------------------------',
                  ])
                  setPrinterMsg({ kind: 'ok', text: 'Bluetooth test receipt sent.' })
                } catch (e) {
                  setPrinterMsg({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
                } finally {
                  setPrinterBusy(false)
                }
              }}
              className="mt-2 w-full py-2.5 rounded-xl bg-primary text-white text-sm font-semibold cursor-pointer"
            >
              {printerBusy ? '…' : t('testPrint')}
            </button>
          )}
        </div>

        {printerMsg && (
          <p className={`text-xs mt-3 font-medium ${printerMsg.kind === 'err' ? 'text-destructive' : 'text-primary'}`}>
            {printerMsg.text}
          </p>
        )}
      </section>

      {/* Account */}
      <section className="card-ios p-4 mb-4">
        <h3 className="font-bold mb-3">{t('account')}</h3>
        <div className="flex items-center gap-3 mb-3">
          <span className="w-11 h-11 rounded-2xl bg-primary/10 text-primary grid place-items-center font-extrabold text-lg">
            {me?.name.charAt(0).toUpperCase()}
          </span>
          <div className="flex-1">
            <div className="font-bold">{me?.name}</div>
            <div className="text-xs text-muted-foreground capitalize">{me?.role} · {t('localAccount')}</div>
          </div>
        </div>

        <button type="button" onClick={logout} className="rounded-xl border border-border px-4 py-2">{ur ? 'سائن آؤٹ' : 'Sign out'}</button>
      </section>

      <section className="card-ios p-4 mb-4">
        <h3 className="font-bold mb-3">Data</h3>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={exportData} className="py-3 rounded-xl bg-primary text-white text-sm font-semibold cursor-pointer">
            {t('exportData')}
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className="py-3 rounded-xl border border-border text-sm font-semibold cursor-pointer">
            {t('importData')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) importData(file)
              e.target.value = ''
            }}
          />
          <button
            type="button"
            disabled={resetBusy}
            onClick={() => void handleResetAll()}
            className="col-span-2 py-3 rounded-xl bg-destructive/10 text-destructive text-sm font-semibold cursor-pointer"
          >
            {resetBusy ? 'Resetting…' : t('resetAll')}
          </button>
        </div>
        {dataMsg && (
          <p className={`text-xs mt-2.5 font-medium ${dataMsg.kind === 'err' ? 'text-destructive' : 'text-primary'}`}>
            {dataMsg.text}
          </p>
        )}
      </section>

      <p className="text-center text-[11px] text-muted-foreground/70 pb-6 select-none" aria-label="App version">
        V2.2.27
      </p>
    </div>
  )
}
