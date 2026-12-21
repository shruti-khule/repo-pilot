import { memo, useEffect, useRef } from 'react'
import { tokenize } from '../lib/highlight'
import { cx } from './ui'

const Line = memo(function Line({ n, text, language, hit, first }: { n: number; text: string; language: string | null; hit: boolean; first: boolean }) {
  return (
    <div data-line={n} className={cx('group flex min-w-max', hit && 'bg-hit')}>
      <span
        className={cx(
          'sticky left-0 w-12 shrink-0 select-none border-r pr-3 text-right tabular-nums',
          hit ? 'border-hit-line bg-hit text-accent' : 'border-line bg-code text-subtle/70',
          first && hit && 'font-medium',
        )}
      >
        {n}
      </span>
      <span className="whitespace-pre pl-4 pr-6">
        {text ? tokenize(text, language).map((t, i) => (t.t === 'plain' ? t.v : <span key={i} className={`tok-${t.t}`}>{t.v}</span>)) : ' '}
      </span>
    </div>
  )
})

/** Code with line numbers. `highlight` marks an inclusive 1-based range and scrolls it into view. */
export function CodeView({
  lines, startLine = 1, language, highlight, scrollToLine, className,
}: {
  lines: string[]
  startLine?: number
  language: string | null
  highlight?: [number, number]
  scrollToLine?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const target = scrollToLine ?? highlight?.[0]

  useEffect(() => {
    if (!target || !ref.current) return
    const el = ref.current.querySelector<HTMLElement>(`[data-line="${target}"]`)
    if (el) ref.current.scrollTop += el.getBoundingClientRect().top - ref.current.getBoundingClientRect().top - 48
  }, [target, lines])

  return (
    <div ref={ref} className={cx('overflow-auto bg-code font-mono text-[12.5px] leading-[1.6]', className)}>
      <div className="py-2">
        {lines.map((text, i) => {
          const n = startLine + i
          const hit = !!highlight && n >= highlight[0] && n <= highlight[1]
          return <Line key={n} n={n} text={text} language={language} hit={hit} first={hit && n === highlight![0]} />
        })}
      </div>
    </div>
  )
}
