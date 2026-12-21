import { memo, useMemo, useState } from 'react'
import { ChevronRight, FileText, Folder, FolderOpen } from 'lucide-react'
import type { FileRecord } from '../lib/api'
import { buildTree, langColor, type TreeNode } from '../lib/files'
import { cx } from './ui'

const Node = memo(function Node({ node, depth, selected, onSelect, open, toggle, forceOpen }: {
  node: TreeNode; depth: number; selected: string | null; onSelect: (p: string) => void
  open: Set<string>; toggle: (p: string) => void; forceOpen: boolean
}) {
  const pad = { paddingLeft: 8 + depth * 12 }
  if (node.type === 'file') {
    const active = selected === node.path
    return (
      <button
        onClick={() => onSelect(node.path)}
        style={pad}
        title={node.path}
        className={cx('flex h-7 w-full items-center gap-1.5 rounded pr-2 text-left text-[12.5px]', active ? 'bg-accent-soft text-fg' : 'text-muted hover:bg-hover hover:text-fg')}
      >
        <span className="w-3.5" />
        <FileText className="size-3.5 shrink-0" style={{ color: langColor(node.file?.language ?? null) }} />
        <span className="truncate">{node.name}</span>
      </button>
    )
  }
  const isOpen = forceOpen || open.has(node.path)
  return (
    <div>
      <button onClick={() => toggle(node.path)} style={pad} aria-expanded={isOpen} className="flex h-7 w-full items-center gap-1.5 rounded pr-2 text-left text-[12.5px] text-muted hover:bg-hover hover:text-fg">
        <ChevronRight className={cx('size-3.5 shrink-0 text-subtle transition-transform', isOpen && 'rotate-90')} />
        {isOpen ? <FolderOpen className="size-3.5 shrink-0 text-subtle" /> : <Folder className="size-3.5 shrink-0 text-subtle" />}
        <span className="truncate">{node.name}</span>
        <span className="ml-auto text-[10px] tabular-nums text-subtle">{node.fileCount}</span>
      </button>
      {isOpen && node.children.map((c) => (
        <Node key={c.path + c.type} node={c} depth={depth + 1} selected={selected} onSelect={onSelect} open={open} toggle={toggle} forceOpen={forceOpen} />
      ))}
    </div>
  )
})

export function FileTree({ files, selected, onSelect, filter }: { files: FileRecord[]; selected: string | null; onSelect: (p: string) => void; filter: string }) {
  const needle = filter.trim().toLowerCase()
  const visible = useMemo(() => (needle ? files.filter((f) => f.path.toLowerCase().includes(needle)) : files), [files, needle])
  const tree = useMemo(() => buildTree(visible), [visible])
  // Open the folders leading to the selected file.
  const [open, setOpen] = useState<Set<string>>(() => {
    const s = new Set<string>()
    if (selected) selected.split('/').slice(0, -1).forEach((_, i, a) => s.add(a.slice(0, i + 1).join('/')))
    return s
  })
  const toggle = (p: string) => setOpen((s) => { const n = new Set(s); if (n.has(p)) n.delete(p); else n.add(p); return n })

  if (!visible.length) return <div className="px-3 py-6 text-center text-xs text-subtle">No files match</div>
  return (
    <div className="space-y-px">
      {tree.children.map((c) => (
        <Node key={c.path + c.type} node={c} depth={0} selected={selected} onSelect={onSelect} open={open} toggle={toggle} forceOpen={!!needle && visible.length <= 200} />
      ))}
    </div>
  )
}
