import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { LoaderCircle, X } from 'lucide-react'
import type { Fit } from '@shared/types'
import { useT } from '@/i18n'

const PAGE_WIDTHS = { '3xl': '48rem', '4xl': '56rem' }

/**
 * Max width for a `.page-zoom` container. CSS zoom scales the element's own width too,
 * so dividing by the zoom keeps pages the same width while their text grows.
 */
export function pageWidth(width: keyof typeof PAGE_WIDTHS) {
  return { maxWidth: `calc(${PAGE_WIDTHS[width]} / var(--ui-zoom, 1))` }
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-strong font-medium',
  secondary: 'bg-raised text-fg border border-line hover:bg-hover hover:border-line-strong',
  ghost: 'text-muted hover:text-fg hover:bg-hover',
  danger: 'bg-danger/10 text-danger border border-danger/30 hover:bg-danger/20'
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading,
  icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
  icon?: ReactNode
}) {
  const sizes = { sm: 'h-8 px-3 text-[13px] gap-1.5', md: 'h-9 px-4 text-sm gap-2', lg: 'h-11 px-6 text-[15px] gap-2' }
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center rounded-xl transition-colors whitespace-nowrap select-none',
        'disabled:opacity-40 disabled:pointer-events-none cursor-pointer',
        variants[variant],
        sizes[size],
        className
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  )
}

export function IconButton({
  label,
  className,
  children,
  active,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      title={label}
      aria-label={label}
      className={cx(
        'inline-flex items-center justify-center size-8 rounded-lg transition-colors cursor-pointer',
        'disabled:opacity-40 disabled:pointer-events-none',
        active ? 'text-accent bg-accent-soft' : 'text-muted hover:text-fg hover:bg-hover',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-2xl border border-line bg-panel', className)}>{children}</div>
}

export function Badge({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'accent' | 'warn' | 'danger' | 'ok'; children: ReactNode; className?: string }) {
  const tones = {
    neutral: 'bg-raised text-muted border-line',
    accent: 'bg-accent-soft text-accent border-accent/25',
    warn: 'bg-warn/10 text-warn border-warn/25',
    danger: 'bg-danger/10 text-danger border-danger/25',
    ok: 'bg-ok/10 text-ok border-ok/25'
  }
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap', tones[tone], className)}>
      {children}
    </span>
  )
}

export function FitBadge({ fit }: { fit: Fit }) {
  const t = useT()
  const tone = { great: 'ok', ok: 'accent', tight: 'warn', 'too-big': 'danger' } as const
  return (
    <Badge tone={tone[fit]}>
      <span className="size-1.5 rounded-full bg-current" />
      {t(`models.fit.${fit}`)}
    </Badge>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange(v: boolean): void; label?: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer',
        checked ? 'bg-accent' : 'bg-line-strong'
      )}
    >
      <span
        className={cx(
          'absolute size-5 rounded-full bg-white shadow transition-all',
          checked ? 'start-[22px]' : 'start-0.5'
        )}
      />
    </button>
  )
}

/** Three small dots used as a 1–3 rating. */
export function Dots({ value, label }: { value: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
      {label}
      <span className="inline-flex gap-0.5">
        {[1, 2, 3].map((i) => (
          <span key={i} className={cx('size-1.5 rounded-full', i <= value ? 'bg-accent' : 'bg-line-strong')} />
        ))}
      </span>
    </span>
  )
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-full bg-line', className)}>
      <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cx('size-4 animate-spin', className)} />
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose(): void; title: string; children: ReactNode }) {
  const t = useT()
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-6 fade-up" onMouseDown={onClose}>
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-line bg-panel p-6 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-[17px] font-semibold">{title}</h2>
          <IconButton label={t('common.close')} onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-64 flex-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  )
}

export function Section({ title, description, children, actions }: { title: string; description?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="mb-10">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {description && <p className="mt-1 text-[13px] leading-relaxed text-muted">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange(v: T): void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div className="mb-6 inline-flex max-w-full flex-wrap rounded-xl border border-line bg-panel p-1">
      {items.map((it) => (
        <button
          key={it.id}
          onClick={() => onChange(it.id)}
          className={cx(
            'flex items-center gap-2 whitespace-nowrap rounded-lg px-4 py-1.5 text-[13px] transition-colors cursor-pointer',
            value === it.id ? 'bg-raised text-fg shadow-sm' : 'text-muted hover:text-fg'
          )}
        >
          {it.label}
          {it.count !== undefined && <span className="rounded-full bg-line px-1.5 text-[11px] text-muted">{it.count}</span>}
        </button>
      ))}
    </div>
  )
}
