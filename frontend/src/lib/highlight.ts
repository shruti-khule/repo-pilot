/**
 * A deliberately small, line-by-line highlighter: comments, strings, numbers and keywords.
 * It doesn't track state across lines (multi-line strings/comments), which is fine for
 * reading snippets and keeps the bundle free of a full grammar engine.
 */
export type Token = { t: 'plain' | 'kw' | 'str' | 'com' | 'num' | 'fn'; v: string }

const KW = new Set(
  (
    'def class return if elif else for while in not and or is None True False import from as with try except finally raise ' +
    'async await yield lambda pass break continue global nonlocal assert del self cls ' +
    'function const let var new this typeof instanceof interface type enum export default extends implements ' +
    'public private protected static readonly null undefined true false void switch case throw catch ' +
    'func package struct go defer chan map range fn let mut impl trait pub use mod match where crate ' +
    'int float bool str string boolean number'
  ).split(' '),
)

const HASH_COMMENT = new Set(['Python', 'Shell', 'Ruby', 'YAML', 'TOML', 'Dockerfile', 'Makefile'])
const NO_HIGHLIGHT = new Set(['Markdown', 'reStructuredText', 'JSON'])

export function languageFromPath(path: string): string | null {
  const ext = path.slice(path.lastIndexOf('.')).toLowerCase()
  const map: Record<string, string> = {
    '.py': 'Python', '.js': 'JavaScript', '.jsx': 'JavaScript', '.mjs': 'JavaScript', '.ts': 'TypeScript', '.tsx': 'TypeScript',
    '.go': 'Go', '.rs': 'Rust', '.java': 'Java', '.rb': 'Ruby', '.sh': 'Shell', '.yml': 'YAML', '.yaml': 'YAML',
    '.toml': 'TOML', '.md': 'Markdown', '.rst': 'reStructuredText', '.json': 'JSON', '.c': 'C', '.cpp': 'C++', '.cs': 'C#',
  }
  const base = path.split('/').pop() ?? ''
  if (base === 'Dockerfile') return 'Dockerfile'
  if (base === 'Makefile') return 'Makefile'
  return map[ext] ?? null
}

export function tokenize(line: string, language: string | null): Token[] {
  if (language && NO_HIGHLIGHT.has(language)) return [{ t: 'plain', v: line }]
  const hash = language ? HASH_COMMENT.has(language) : false
  const out: Token[] = []
  const re = hash
    ? /(#.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(\b\d[\d_.xXa-fA-F]*\b)|([A-Za-z_][A-Za-z0-9_]*)(?=\s*\()|([A-Za-z_][A-Za-z0-9_]*)/g
    : /(\/\/.*$|\/\*.*?(?:\*\/|$))|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|(\b\d[\d_.xXa-fA-F]*\b)|([A-Za-z_$][A-Za-z0-9_$]*)(?=\s*\()|([A-Za-z_$][A-Za-z0-9_$]*)/g
  let last = 0
  for (const m of line.matchAll(re)) {
    const i = m.index ?? 0
    if (i > last) out.push({ t: 'plain', v: line.slice(last, i) })
    if (m[1]) out.push({ t: 'com', v: m[1] })
    else if (m[2]) out.push({ t: 'str', v: m[2] })
    else if (m[3]) out.push({ t: 'num', v: m[3] })
    else if (m[4]) out.push({ t: KW.has(m[4]) ? 'kw' : 'fn', v: m[4] })
    else if (m[5]) out.push({ t: KW.has(m[5]) ? 'kw' : 'plain', v: m[5] })
    last = i + m[0].length
  }
  if (last < line.length) out.push({ t: 'plain', v: line.slice(last) })
  return out
}
