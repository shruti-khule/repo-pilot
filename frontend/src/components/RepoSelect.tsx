import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, FolderGit2 } from 'lucide-react'
import type { RepoRecord } from '../lib/api'
import { shortSha } from '../lib/format'
import { RepoAvatar } from './RepoAvatar'
import { cx } from './ui'

/** Dropdown of ready repositories (search only works on ready ones). */
export function RepoSelect({ repos, value, onChange }: { repos: RepoRecord[]; value: number | null; onChange: (id: number) => void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const current = repos.find((r) => r.id === value)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  const list = repos.filter((r) => `${r.owner}/${r.name} ${r.ref}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} className="flex h-8 max-w-72 items-center gap-2 rounded-md border border-line bg-panel px-2 text-[13px] hover:border-line-strong">
        {current ? <RepoAvatar owner={current.owner} name={current.name} className="size-5 text-[9px]" /> : <FolderGit2 className="size-4 text-subtle" />}
        <span className="truncate">{current ? `${current.owner}/${current.name}` : 'Select a repository'}</span>
        {current && <span className="font-mono text-[11px] text-subtle">{current.ref}</span>}
        <ChevronDown className="size-3.5 shrink-0 text-subtle" />
      </button>
      {open && (
        <div className="animate-in absolute left-0 top-9 z-30 w-80 rounded-lg border border-line-strong bg-panel p-1 shadow-2xl shadow-black/40">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a repository…" className="mb-1 h-8 w-full rounded-md bg-transparent px-2 text-[13px] outline-none placeholder:text-subtle" />
          <div role="listbox" className="max-h-72 overflow-y-auto border-t border-line pt-1">
            {list.length === 0 && <div className="px-2 py-3 text-center text-xs text-subtle">No ready repositories</div>}
            {list.map((r) => (
              <button key={r.id} role="option" aria-selected={r.id === value} onClick={() => { onChange(r.id); setOpen(false); setQ('') }} className={cx('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-hover', r.id === value && 'bg-hover')}>
                <RepoAvatar owner={r.owner} name={r.name} className="size-5 text-[9px]" />
                <span className="min-w-0 flex-1 truncate">{r.owner}/<span className="font-medium">{r.name}</span></span>
                <span className="font-mono text-[11px] text-subtle">{r.ref}@{shortSha(r.sha)}</span>
                {r.id === value && <Check className="size-3.5 text-accent" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
