/** SQLite stores UTC without a zone ("2026-12-21T16:33:57"): read it as UTC. */
export function parseDate(value: string): Date {
  const hasZone = /([zZ]|[+-]\d\d:?\d\d)$/.test(value)
  return new Date(hasZone ? value : `${value.replace(' ', 'T')}Z`)
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

export function timeAgo(value: string, now = Date.now()): string {
  const diff = (parseDate(value).getTime() - now) / 1000
  const abs = Math.abs(diff)
  if (abs < 45) return 'just now'
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['minute', 60], ['hour', 3600], ['day', 86400], ['week', 604800], ['month', 2629800], ['year', 31557600],
  ]
  let unit: [Intl.RelativeTimeFormatUnit, number] = units[0]
  for (const u of units) if (abs >= u[1]) unit = u
  return rtf.format(Math.round(diff / unit[1]), unit[0])
}

export function fullDate(value: string): string {
  return parseDate(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

const nf = new Intl.NumberFormat()
export const num = (n: number) => nf.format(n)

export function compact(n: number): string {
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n)
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export const shortSha = (sha: string) => sha.slice(0, 7)

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message
  return String(e)
}
