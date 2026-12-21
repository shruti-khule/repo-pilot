import type { ChunkRecord, FileRecord } from './api'

export interface TreeNode {
  name: string
  path: string
  type: 'dir' | 'file'
  children: TreeNode[]
  file?: FileRecord
  fileCount: number
}

/** Turn the flat file list from /files into a sorted folder tree (folders first). */
export function buildTree(files: FileRecord[]): TreeNode {
  const root: TreeNode = { name: '', path: '', type: 'dir', children: [], fileCount: 0 }
  for (const f of files) {
    const parts = f.path.split('/')
    let node = root
    node.fileCount++
    parts.forEach((part, i) => {
      const isFile = i === parts.length - 1
      const path = parts.slice(0, i + 1).join('/')
      let child = node.children.find((c) => c.name === part && c.type === (isFile ? 'file' : 'dir'))
      if (!child) {
        child = { name: part, path, type: isFile ? 'file' : 'dir', children: [], fileCount: 0, file: isFile ? f : undefined }
        node.children.push(child)
      }
      if (!isFile) child.fileCount++
      node = child
    })
  }
  const sort = (n: TreeNode) => {
    n.children.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1))
    n.children.forEach(sort)
  }
  sort(root)
  return root
}

/**
 * The backend has no "file content" endpoint, but its chunks cover every non-blank line of a
 * file with exact line numbers. Stitching them back together gives the file as indexed.
 * Lines that no chunk covers were blank (the chunker skips all-blank spans).
 */
export function linesFromChunks(chunks: ChunkRecord[], lineCount?: number): string[] {
  const max = Math.max(lineCount ?? 0, ...chunks.map((c) => c.end_line), 0)
  const lines: string[] = new Array(max).fill('')
  for (const c of chunks) {
    c.content.split('\n').forEach((text, i) => {
      const n = c.start_line + i
      if (n <= max) lines[n - 1] = text
    })
  }
  return lines
}

/** Definitions found by the Python chunker, for a file outline. Windows have no symbol. */
export function outlineFromChunks(chunks: ChunkRecord[]) {
  const seen = new Set<string>()
  return chunks
    .filter((c) => c.symbol && (c.kind === 'function' || c.kind === 'class'))
    .filter((c) => {
      const k = `${c.symbol}:${c.kind}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .map((c) => ({ symbol: c.symbol as string, kind: c.kind, line: c.start_line, end: c.end_line }))
}

// Accent colours per language, picked to be legible on dark and light backgrounds.
const LANG_COLORS: Record<string, string> = {
  Python: '#3b82c4', TypeScript: '#3178c6', JavaScript: '#d4b830', Go: '#00add8', Rust: '#c56a3c',
  Java: '#b07219', Kotlin: '#a97bff', Ruby: '#cc342d', PHP: '#7a86b8', C: '#7f8c8d', 'C++': '#f34b7d',
  'C#': '#2f9e44', Swift: '#f05138', Scala: '#c22d40', Shell: '#89e051', SQL: '#e38c00', HTML: '#e34c26',
  CSS: '#663399', SCSS: '#c6538c', Vue: '#41b883', Markdown: '#8b8b94', reStructuredText: '#6b7280',
  JSON: '#a3a3a3', YAML: '#cb171e', TOML: '#9c4221', XML: '#0060ac', Dockerfile: '#384d54', Makefile: '#427819',
}
export const langColor = (lang: string | null) => (lang && LANG_COLORS[lang]) || '#6b6b75'

export function languageBreakdown(files: FileRecord[]) {
  const by = new Map<string, { files: number; lines: number }>()
  for (const f of files) {
    const k = f.language ?? 'Other'
    const v = by.get(k) ?? { files: 0, lines: 0 }
    v.files++
    v.lines += f.line_count
    by.set(k, v)
  }
  const total = files.reduce((s, f) => s + f.line_count, 0) || 1
  return [...by.entries()]
    .map(([language, v]) => ({ language, ...v, share: v.lines / total }))
    .sort((a, b) => b.lines - a.lines)
}

export function parseGitHubUrl(input: string): { owner: string; name: string } | null {
  const m = input.trim().match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:[/?#].*)?$/)
  return m ? { owner: m[1], name: m[2] } : null
}
