import { Fragment, type ReactNode } from 'react'
import { languageFromPath, tokenize } from '../lib/highlight'
import { cx } from './ui'

/**
 * A small Markdown renderer for LLM answers: headings, paragraphs, lists, quotes, tables,
 * fenced code, inline code, bold, italic, links and [n] citation markers.
 * Everything renders as React text, so model output can never inject HTML.
 */

type CiteRenderer = (numbers: number[], key: string) => ReactNode

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*|__[^_\n]+__)|(\[(\d+(?:\s*,\s*\d+)*)\])|(\[[^\]\n]+\]\((https?:\/\/[^)\s]+)\))|(\*[^*\n]+\*|(?<![A-Za-z0-9])_[^_\n]+_(?![A-Za-z0-9]))/g

function inline(text: string, cite: CiteRenderer, keyBase: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let i = 0
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0
    if (at > last) out.push(text.slice(last, at))
    const k = `${keyBase}-${i++}`
    if (m[1]) out.push(<code key={k} className="rounded bg-elevated px-1 py-px font-mono text-[0.88em] text-fg">{m[1].slice(1, -1)}</code>)
    else if (m[2]) out.push(<strong key={k} className="font-semibold text-fg">{inline(m[2].slice(2, -2), cite, k)}</strong>)
    else if (m[3]) out.push(cite(m[4].split(',').map((n) => Number(n.trim())), k))
    else if (m[5]) {
      const label = m[5].slice(1, m[5].indexOf(']('))
      out.push(<a key={k} href={m[6]} target="_blank" rel="noreferrer" className="text-accent underline-offset-2 hover:underline">{label}</a>)
    } else if (m[7]) out.push(<em key={k}>{inline(m[7].slice(1, -1), cite, k)}</em>)
    last = at + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const language = lang ? languageFromPath(`x.${lang === 'python' ? 'py' : lang === 'typescript' ? 'ts' : lang === 'javascript' ? 'js' : lang}`) : null
  return (
    <div className="overflow-hidden rounded-md border border-line">
      {lang && <div className="border-b border-line bg-elevated/60 px-3 py-1 font-mono text-[10.5px] text-subtle">{lang}</div>}
      <pre className="overflow-x-auto bg-code px-3 py-2 font-mono text-[12.5px] leading-[1.6]">
        {code.split('\n').map((line, i) => (
          <div key={i}>{line ? tokenize(line, language).map((t, j) => (t.t === 'plain' ? <Fragment key={j}>{t.v}</Fragment> : <span key={j} className={`tok-${t.t}`}>{t.v}</span>)) : ' '}</div>
        ))}
      </pre>
    </div>
  )
}

const isTableSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l)
const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())

export function Markdown({ text, cite, className }: { text: string; cite: CiteRenderer; className?: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  let b = 0

  while (i < lines.length) {
    const line = lines[i]
    const key = `b${b++}`

    if (!line.trim()) { i++; continue }

    const fence = line.match(/^\s*```\s*([\w+#.-]*)/)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++])
      i++ // closing fence (or end)
      blocks.push(<CodeBlock key={key} code={body.join('\n')} lang={fence[1].toLowerCase()} />)
      continue
    }

    const h = line.match(/^(#{1,6})\s+(.*)$/)
    if (h) {
      const size = h[1].length <= 2 ? 'text-[15px]' : 'text-[14px]'
      blocks.push(<div key={key} role="heading" aria-level={h[1].length} className={cx('mt-1 font-semibold text-fg', size)}>{inline(h[2], cite, key)}</div>)
      i++
      continue
    }

    if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]))
      blocks.push(
        <div key={key} className="overflow-x-auto rounded-md border border-line">
          <table className="w-full text-[13px]">
            <thead className="bg-elevated/60"><tr>{head.map((c, j) => <th key={j} className="border-b border-line px-3 py-1.5 text-left font-medium">{inline(c, cite, `${key}h${j}`)}</th>)}</tr></thead>
            <tbody>{rows.map((r, ri) => <tr key={ri} className="border-b border-line last:border-0">{r.map((c, j) => <td key={j} className="px-3 py-1.5 align-top">{inline(c, cite, `${key}r${ri}c${j}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      )
      continue
    }

    const listRe = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
    if (listRe.test(line)) {
      const ordered = /^\s*\d/.test(line)
      const items: { text: string; indent: number }[] = []
      const sameKind = (l: string) => { const m = l.match(listRe); return !!m && (m[1].length > 0 || /^\d/.test(m[2]) === ordered) }
      while (i < lines.length && (sameKind(lines[i]) || (lines[i].startsWith('  ') && lines[i].trim() && items.length))) {
        const m = lines[i].match(listRe)
        if (m) items.push({ text: m[3], indent: m[1].length })
        else items[items.length - 1].text += ' ' + lines[i].trim()
        i++
      }
      const Tag = ordered ? 'ol' : 'ul'
      blocks.push(
        <Tag key={key} className={cx('space-y-1 pl-5', ordered ? 'list-decimal' : 'list-disc', 'marker:text-subtle')}>
          {items.map((it, j) => <li key={j} style={it.indent ? { marginLeft: it.indent * 6 } : undefined}>{inline(it.text, cite, `${key}-${j}`)}</li>)}
        </Tag>,
      )
      continue
    }

    if (line.startsWith('>')) {
      const quote: string[] = []
      while (i < lines.length && lines[i].startsWith('>')) quote.push(lines[i++].replace(/^>\s?/, ''))
      blocks.push(<blockquote key={key} className="border-l-2 border-line-strong pl-3 text-muted">{inline(quote.join(' '), cite, key)}</blockquote>)
      continue
    }

    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^\s*```/.test(lines[i]) && !/^#{1,6}\s/.test(lines[i]) && !listRe.test(lines[i]) && !lines[i].startsWith('>')) {
      para.push(lines[i++].trim())
    }
    blocks.push(<p key={key}>{inline(para.join(' '), cite, key)}</p>)
  }

  return <div className={cx('space-y-3 text-[13.5px] leading-relaxed text-fg/90', className)}>{blocks}</div>
}
