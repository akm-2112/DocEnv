import { useEffect, useRef, useState } from 'react'

const choices = { light: 'Light', dark: 'Dark', system: 'System' } as const
type Appearance = keyof typeof choices
const storageKey = 'docenv.appearance'

function readAppearance(): Appearance {
  try {
    const value = localStorage.getItem(storageKey)
    if (value === 'light' || value === 'dark') return value
  } catch {
    // The preference can still be changed for this session.
  }
  return 'system'
}

function setAppearance(value: Appearance) {
  document.documentElement.dataset.appearance = value
}

setAppearance(readAppearance())

function AppearanceIcon({ value }: { value: Appearance }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {value === 'light' && <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>}
      {value === 'dark' && <path d="M20.5 15a9 9 0 0 1-11.5-11.5A9 9 0 1 0 20.5 15Z" />}
      {value === 'system' && <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M12 16v4m-4 0h8" /></>}
    </svg>
  )
}

export function AppearanceControl() {
  const [value, setValue] = useState<Appearance>(() =>
    (document.documentElement.dataset.appearance as Appearance | undefined) ?? 'system')
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== storageKey && event.key !== null) return
      const appearance = readAppearance()
      setAppearance(appearance)
      setValue(appearance)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  useEffect(() => {
    if (!open) return
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  function choose(appearance: Appearance) {
    setAppearance(appearance)
    setValue(appearance)
    try { localStorage.setItem(storageKey, appearance) } catch { /* The current session still uses the selected appearance. */ }
    setOpen(false)
    trigger.current?.focus()
  }

  return (
    <div className="appearance-control" ref={container} onKeyDown={(event) => {
      if (event.key !== 'Escape' || !open) return
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
    }} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}>
      <button className="appearance-trigger" type="button" ref={trigger} aria-expanded={open}
        aria-label={`Appearance: ${choices[value]}`} title={`Appearance: ${choices[value]}`} onClick={() => setOpen(!open)}>
        <AppearanceIcon value={value} />
      </button>
      {open && (
        <div className="appearance-options" role="group" aria-label="Appearance options">
          {(Object.keys(choices) as Appearance[]).map((option) => (
            <button key={option} type="button" aria-pressed={value === option} onClick={() => choose(option)}>
              <AppearanceIcon value={option} />
              {choices[option]}
              {value === option && (
                <svg className="appearance-check" width="16" height="16" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m5 12 4 4L19 6" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
