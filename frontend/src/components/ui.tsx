import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { AlertTriangle, CircleCheck, CircleX, Loader2, X } from 'lucide-react'
import type { RepoStatus } from '../lib/api'
import { ApiError } from '../lib/api'
import { errorMessage } from '../lib/format'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ---- Button ------------------------------------------------------------------

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:brightness-110 border border-transparent font-medium',
  secondary: 'bg-elevated text-fg border border-line hover:bg-hover hover:border-line-strong',
  ghost: 'text-muted hover:text-fg hover:bg-hover border border-transparent',
  danger: 'text-red-400 border border-line hover:bg-red-500/10',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'sm' | 'md'
  loading?: boolean
  icon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md whitespace-nowrap transition-colors select-none',
        'disabled:opacity-50 disabled:pointer-events-none',
        size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-[13px]',
        variants[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-3.5 animate-spin" /> : icon}
      {children}
    </button>
  )
})

// ---- Inputs ------------------------------------------------------------------

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cx(
        'h-8 w-full rounded-md border border-line bg-panel px-2.5 text-[13px] text-fg placeholder:text-subtle',
        'outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent-soft',
        className,
      )}
      {...rest}
    />
  )
})

export function Segmented<T extends string>({
  value, onChange, options, size = 'md', label,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode; title?: string }[]
  size?: 'sm' | 'md'
  label?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-line bg-panel p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-[5px] px-2.5 transition-colors inline-flex items-center gap-1.5',
            size === 'sm' ? 'h-6 text-xs' : 'h-7 text-[13px]',
            value === o.value ? 'bg-elevated text-fg shadow-sm ring-1 ring-line-strong' : 'text-muted hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---- Display -----------------------------------------------------------------

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-lg border border-line bg-panel', className)}>{children}</div>
}

export function Badge({ children, className, tone = 'neutral', title }: {
  children: ReactNode; className?: string; tone?: 'neutral' | 'accent' | 'green' | 'amber' | 'red'; title?: string
}) {
  const tones = {
    neutral: 'border-line text-muted bg-elevated',
    accent: 'border-transparent text-accent bg-accent-soft',
    green: 'border-transparent text-emerald-500 bg-emerald-500/10',
    amber: 'border-transparent text-amber-500 bg-amber-500/10',
    red: 'border-transparent text-red-400 bg-red-500/10',
  }
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded-full border px-2 h-5 text-[11px] font-medium whitespace-nowrap', tones[tone], className)}>
      {children}
    </span>
  )
}

export function StatusBadge({ status, title }: { status: RepoStatus; title?: string }) {
  if (status === 'ready') return <Badge tone="green" title={title}><CircleCheck className="size-3" />Ready</Badge>
  if (status === 'ingesting') return <Badge tone="amber" title={title}><Loader2 className="size-3 animate-spin" />Indexing</Badge>
  return <Badge tone="red" title={title}><CircleX className="size-3" />Failed</Badge>
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('size-4 animate-spin text-subtle', className)} />
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded bg-elevated', className)} />
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-elevated px-1 font-mono text-[10px] text-subtle">{children}</kbd>
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-3 grid size-10 place-items-center rounded-lg border border-line bg-elevated text-subtle">{icon}</div>}
      <div className="text-sm font-medium">{title}</div>
      {children && <div className="mt-1 max-w-sm text-[13px] text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const net = error instanceof ApiError && error.isNetwork
  return (
    <div className={cx('flex items-start gap-3 rounded-lg border border-red-500/25 bg-red-500/5 text-[13px]', compact ? 'p-3' : 'p-4')}>
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-400" />
      <div className="min-w-0 flex-1">
        <div className="font-medium text-fg">{net ? 'Backend unreachable' : 'Something went wrong'}</div>
        <div className="mt-0.5 break-words text-muted">{errorMessage(error)}</div>
        {net && <div className="mt-1 text-subtle">Start it with <code className="font-mono text-muted">uv run uvicorn main:app --reload</code> in <code className="font-mono text-muted">backend/</code>.</div>}
      </div>
      {onRetry && <Button size="sm" onClick={onRetry}>Retry</Button>}
    </div>
  )
}

export function Notice({ tone = 'neutral', icon, children, className }: { tone?: 'neutral' | 'amber' | 'accent'; icon?: ReactNode; children: ReactNode; className?: string }) {
  const tones = {
    neutral: 'border-line bg-elevated/60 text-muted',
    amber: 'border-amber-500/25 bg-amber-500/5 text-muted',
    accent: 'border-accent/25 bg-accent-soft text-muted',
  }
  return <div className={cx('flex items-start gap-2.5 rounded-md border px-3 py-2 text-[13px]', tones[tone], className)}>{icon && <span className="mt-0.5 shrink-0">{icon}</span>}<div className="min-w-0">{children}</div></div>
}

export function PageHeader({ title, description, actions, children }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[20px] font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-[13px] text-muted">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

// ---- Dialog ------------------------------------------------------------------

export function Dialog({ open, onClose, title, description, children, footer, width = 'max-w-md' }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode; width?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const lastFocus = useRef<Element | null>(null)
  useEffect(() => {
    if (!open) return
    lastFocus.current = document.activeElement
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('input, button:not([data-close])')?.focus())
    return () => {
      window.removeEventListener('keydown', onKey)
      ;(lastFocus.current as HTMLElement | null)?.focus?.()
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={cx('animate-in w-full rounded-xl border border-line-strong bg-panel shadow-2xl shadow-black/40', width)}>
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold">{title}</h2>
            {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
          </div>
          <button data-close onClick={onClose} aria-label="Close" className="rounded p-1 text-subtle hover:bg-hover hover:text-fg"><X className="size-4" /></button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-xs font-medium text-muted">{label}</label>
      {children}
      {hint && <div className="text-xs text-subtle">{hint}</div>}
    </div>
  )
}
