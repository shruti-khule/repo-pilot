import { cx } from './ui'

/** A neutral monogram tile; deterministic hue per owner keeps lists scannable without images. */
export function RepoAvatar({ owner, name, className }: { owner: string; name: string; className?: string }) {
  let h = 0
  for (const c of owner) h = (h * 31 + c.charCodeAt(0)) % 360
  return (
    <div
      className={cx('grid size-7 shrink-0 place-items-center rounded-md border border-line text-[11px] font-semibold uppercase', className)}
      style={{ background: `hsl(${h} 40% 50% / 0.12)`, color: `hsl(${h} 55% 62%)` }}
      aria-hidden
    >
      {name.slice(0, 2)}
    </div>
  )
}
