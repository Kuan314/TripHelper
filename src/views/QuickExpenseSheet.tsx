import { useEffect, useRef, useState } from 'react'
import type { CompressedImage } from '../imageCompress'
import type { Receipt } from '../receipt'
import { useReceiptImages } from '../receiptImages'
import { useApp } from '../store'
import { Sheet } from '../ui'
import { today, uid } from '../utils'
import { ReceiptItems, ReceiptScanControls, useReceiptScan } from './ReceiptParts'

const LAST_CUR_KEY = 'th.lastExpCur'
const LAST_PAYER_KEY = 'th.lastExpPayer'

export default function QuickExpenseSheet({ onClose, initialFile }: { onClose: () => void; initialFile?: File }) {
  const { trip, of, save, toHome, readOnly } = useApp()
  const receiptImages = useReceiptImages()
  const amountRef = useRef<HTMLInputElement>(null)
  const initialTrip = useRef(trip?.id)
  const savingRef = useRef(false)
  const started = useRef(false)
  const people = of('travellers')
  const currencies = trip ? [...new Set([...trip.currencies, trip.home])] : ['MYR']
  const defaultCur = (() => {
    try {
      const saved = localStorage.getItem(LAST_CUR_KEY)
      if (saved && currencies.includes(saved)) return saved
    } catch { /* ignore */ }
    return trip?.currencies.find((c) => c !== trip.home) ?? trip?.home ?? 'MYR'
  })()
  const defaultPayer = (() => {
    try {
      const saved = localStorage.getItem(LAST_PAYER_KEY)
      if (saved && people.some((p) => p.id === saved)) return saved
    } catch { /* ignore */ }
    return people[0]?.id ?? ''
  })()

  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(defaultCur)
  const [paidBy, setPaidBy] = useState(defaultPayer)
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [receipt, setReceipt] = useState<Receipt>()
  const [image, setImage] = useState<CompressedImage>()
  const [keepImage, setKeepImage] = useState(true)
  const [dateNote, setDateNote] = useState('')
  const [currencyNote, setCurrencyNote] = useState('')
  const [amountWarning, setAmountWarning] = useState('')
  const [saving, setSaving] = useState(false)

  const scanner = useReceiptScan((r, img) => {
    setTitle(r.merchant)
    setAmount(r.total === null ? '' : String(r.total))
    setCurrency(r.currency)
    setDate(r.date)
    setDateNote(r.dateNote)
    setCurrencyNote(r.currencyNote)
    setAmountWarning(r.totalError)
    setNote(r.note)
    setReceipt(r)
    setImage(img)
    setError('')
  })

  useEffect(() => {
    if (initialFile) {
      if (!started.current) {
        started.current = true
        void scanner.scan(initialFile)
      }
    } else amountRef.current?.focus()
  }, [])

  if (!trip) return null

  function close() {
    if (!savingRef.current) onClose()
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (scanner.busy || savingRef.current) return
    if (readOnly || trip!.id !== initialTrip.current) {
      setError('You cannot add this expense to the current trip.')
      return
    }
    const num = parseFloat(amount)
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter an amount greater than 0.')
      amountRef.current?.focus()
      return
    }
    if (receipt && !date) {
      setError('Choose a date for this expense.')
      return
    }
    const home = toHome(num, currency)
    if (!Number.isFinite(home)) {
      setError('No exchange rate yet. Refresh rates in Money → Currency first.')
      return
    }
    if (!people.length) {
      setError('Add a traveller in More → Trip details first.')
      return
    }
    const payer = paidBy || people[0].id
    const perPerson = home / people.length
    const shares = Object.fromEntries(people.map((p) => [p.id, perPerson]))
    const id = uid()
    let hasImage = false
    if (receipt) {
      savingRef.current = true
      setSaving(true)
      setError('')
    }
    if (receipt && keepImage && image) {
      try {
        if (image.data.length > 900000) throw new Error('Image too large')
        hasImage = await receiptImages.saveReceiptImage(id, image)
        if (!hasImage) throw new Error('Image not saved')
      } catch {
        await receiptImages.deleteReceiptImage(id)
        savingRef.current = false
        setSaving(false)
        setError('Could not save the receipt photo. Try saving again, or untick Keep receipt photo to save without it.')
        return
      }
    }
    save('expenses', {
      id,
      tripId: trip!.id,
      title: title.trim() || 'Expense',
      date: receipt ? date : today(),
      amount: num,
      currency,
      homeAmount: home,
      paidBy: payer,
      shares,
      ...(receipt ? {
        ...(note.trim() ? { note: note.trim() } : {}),
        receipt: {
          items: receipt.items,
          ...(receipt.tax !== undefined ? { tax: receipt.tax } : {}),
          hasImage,
        },
      } : {}),
    })
    try {
      localStorage.setItem(LAST_CUR_KEY, currency)
      localStorage.setItem(LAST_PAYER_KEY, payer)
    } catch { /* ignore */ }
    savingRef.current = false
    setSaving(false)
    onClose()
  }

  const options = [...new Set([...currencies, currency])]

  return (
    <Sheet
      title={receipt ? 'Review receipt' : 'Quick expense'}
      onClose={close}
      footer={
        <button type="submit" form="quick-expense-form" className="btn btn-primary w-full"
          disabled={!people.length || scanner.busy || saving || readOnly}>
          {saving ? 'Saving…' : 'Save expense'}
        </button>
      }
    >
      <form id="quick-expense-form" className="grid gap-3" onSubmit={(e) => void submit(e)}>
        <ReceiptScanControls scanner={scanner} rescanning={!!receipt} />
        {receipt && <p role="status" className="muted text-xs">Check the details below. The expense is only saved when you tap Save expense.</p>}
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2 grid gap-1 text-sm font-medium">
            Amount
            <input
              ref={amountRef}
              className="field text-2xl font-bold"
              type="number"
              inputMode="decimal"
              step="any"
              min="0.01"
              placeholder="0"
              value={amount}
              onChange={(e) => { setAmount(e.target.value); setError(''); setAmountWarning('') }}
              required
            />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Currency
            <select
              className="field text-base font-semibold"
              value={currency}
              onChange={(e) => { setCurrency(e.target.value); setCurrencyNote('') }}
              aria-label="Currency"
            >
              {options.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>

        {amountWarning && <p role="alert" className="-mt-1 text-sm font-medium text-amber-800 dark:text-amber-300">{amountWarning}</p>}
        {currencyNote && <p className="muted -mt-1 text-xs">{currencyNote}</p>}

        <label className="grid gap-1 text-sm font-medium">
          <span>{receipt ? 'Merchant' : <>Note <span className="muted inline font-normal">(optional)</span></>}</span>
          <input
            className="field"
            placeholder={receipt ? 'Merchant' : 'e.g. Ramen, taxi, snacks'}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        {receipt && (
          <>
            <div className="grid gap-1">
              <label className="grid gap-1 text-sm font-medium">
                Date
                <input className="field" type="date" value={date} required
                  onChange={(e) => { setDate(e.target.value); setDateNote('') }} />
              </label>
              {dateNote && <p className="text-xs text-amber-800 dark:text-amber-300">{dateNote}</p>}
            </div>
            <ReceiptItems items={receipt.items} tax={receipt.tax} currency={receipt.currency} />
            <label className="grid gap-1 text-sm font-medium">
              <span>Receipt note <span className="muted inline font-normal">(optional)</span></span>
              <textarea className="field min-h-16 text-sm" rows={2} maxLength={500}
                value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </>
        )}

        {people.length > 1 && (
          <div className="grid gap-1">
            <span className="text-sm font-medium">Paid by</span>
            <div className="flex flex-wrap gap-1.5">
              {people.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPaidBy(p.id)}
                  className={`chip ${paidBy === p.id ? 'chip-active' : ''}`}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <p className="muted text-xs">Split equally between all {people.length} travellers.</p>
          </div>
        )}

        {receipt && image && (
          <div className="flex items-center gap-3 rounded-xl border border-stone-200 p-3 dark:border-stone-800">
            <img src={'data:' + image.mime + ';base64,' + image.data} alt="Scanned receipt"
              className="h-14 w-12 shrink-0 rounded-md bg-white object-cover" />
            <label className="grid min-w-0 flex-1 cursor-pointer gap-0.5 text-sm">
              <span className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={keepImage} disabled={saving}
                  onChange={(e) => setKeepImage(e.target.checked)} />
                Keep receipt photo
              </span>
              <span className="muted text-xs">
                {receiptImages.shared ? 'Shared with everyone on this trip.' : 'Stored on this device only.'}
              </span>
            </label>
          </div>
        )}

        {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
      </form>
    </Sheet>
  )
}
