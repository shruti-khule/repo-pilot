import { useState } from 'react'
import { AlertTriangle, Check, ChevronRight, CircleCheck, Copy, Cpu, Scissors } from 'lucide-react'
import type { AskResponse, SearchHit } from '../lib/api'
import { Markdown } from './Markdown'
import { Badge, cx } from './ui'

/** An LLM answer with clickable [n] citations, its grounding checks, and the snippets it was given. */
export function AnswerView({ res, onInspect, activeId }: { res: AskResponse; onInspect: (hit: SearchHit) => void; activeId?: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const cited = new Set(res.citations.map((c) => c.number))
  const valid = (n: number) => n >= 1 && n <= res.sources.length

  const cite = (numbers: number[], key: string) => (
    <span key={key} className="whitespace-nowrap">
      {numbers.map((n) => {
        const hit = valid(n) ? res.sources[n - 1] : undefined
        return hit ? (
          <button
            key={n}
            onClick={() => onInspect(hit)}
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(null)}
            title={`${hit.path}:${hit.start_line}-${hit.end_line}${hit.symbol ? ` (${hit.symbol})` : ''}`}
            className="mx-px inline-flex h-[18px] min-w-[18px] -translate-y-px items-center justify-center rounded bg-accent-soft px-1 align-middle font-mono text-[10.5px] font-medium text-accent hover:bg-accent hover:text-accent-fg"
          >
            {n}
          </button>
        ) : (
          <span key={n} title="The model cited a snippet it was never given" className="mx-px inline-flex h-[18px] min-w-[18px] -translate-y-px items-center justify-center rounded bg-red-500/10 px-1 align-middle font-mono text-[10.5px] text-red-400 line-through">
            {n}
          </span>
        )
      })}
    </span>
  )

  const copy = async () => {
    await navigator.clipboard.writeText(res.answer)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-line bg-panel">
        <div className="px-4 py-3.5">
          <Markdown text={res.answer} cite={cite} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-3 py-2">
          {res.grounded ? (
            <Badge tone="green" title="Every citation points at a snippet the model was given"><CircleCheck className="size-3" />Grounded in {cited.size} source{cited.size === 1 ? '' : 's'}</Badge>
          ) : res.invalid_citations.length ? (
            <Badge tone="red" title="Some [n] markers don't match any snippet the model was given"><AlertTriangle className="size-3" />Cites unknown snippet{res.invalid_citations.length === 1 ? '' : 's'} {res.invalid_citations.map((n) => `[${n}]`).join(' ')}</Badge>
          ) : res.sources.length ? (
            <Badge tone="amber" title="The answer has no [n] citations, so nothing in it is tied to the code"><AlertTriangle className="size-3" />No citations</Badge>
          ) : null}
          {res.finish_reason === 'length' && <Badge tone="amber" title="The model hit LLM_MAX_TOKENS on the backend"><Scissors className="size-3" />Cut off</Badge>}
          <Badge title={res.retrieval_mode === 'keyword' ? 'Snippets found by keyword search (this repo has no embeddings)' : 'Snippets found by semantic search'}>{res.retrieval_mode} retrieval</Badge>
          {res.sources.length > 0
            ? <span className="ml-auto inline-flex items-center gap-1 font-mono text-[10.5px] text-subtle" title="Model that answered"><Cpu className="size-3" />{res.model}</span>
            : <span className="ml-auto text-[10.5px] text-subtle">No matching code, so the model wasn't asked</span>}
          <button onClick={copy} title="Copy answer" aria-label="Copy answer" className="rounded p-1 text-subtle hover:bg-hover hover:text-fg">
            {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
          </button>
        </div>
      </div>

      {res.sources.length > 0 && (
        <div>
          <div className="mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wide text-subtle">Sources given to the model</div>
          <div className="overflow-hidden rounded-lg border border-line">
            {res.sources.map((s, i) => {
              const n = i + 1
              const isCited = cited.has(n)
              return (
                <button
                  key={s.id}
                  onClick={() => onInspect(s)}
                  onMouseEnter={() => setHover(n)}
                  onMouseLeave={() => setHover(null)}
                  className={cx(
                    'flex w-full items-center gap-2.5 border-b border-line px-3 py-1.5 text-left text-xs transition-colors last:border-0',
                    hover === n || activeId === s.id ? 'bg-accent-soft' : 'hover:bg-hover/60',
                  )}
                >
                  <span className={cx('grid h-[18px] min-w-[18px] place-items-center rounded font-mono text-[10.5px]', isCited ? 'bg-accent-soft text-accent' : 'bg-elevated text-subtle')}>{n}</span>
                  <span className={cx('min-w-0 flex-1 truncate font-mono', isCited ? 'text-fg' : 'text-muted')}>
                    {s.path}<span className="text-subtle">:{s.start_line}–{s.end_line}</span>
                  </span>
                  {s.symbol && <span className="hidden max-w-48 truncate font-mono text-[11px] text-accent/80 sm:block">{s.symbol}</span>}
                  {!isCited && <span className="text-[10.5px] text-subtle">not cited</span>}
                  <ChevronRight className="size-3.5 shrink-0 text-subtle" />
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
