import type { RepoRecord } from '../lib/api'

export const repoFullName = (r: Pick<RepoRecord, 'owner' | 'name'>) => `${r.owner}/${r.name}`

/** Link to the exact indexed commit, so line numbers always match. */
export function githubBlobUrl(repo: RepoRecord, path: string, start?: number, end?: number) {
  const anchor = start ? `#L${start}${end && end !== start ? `-L${end}` : ''}` : ''
  return `https://github.com/${repo.owner}/${repo.name}/blob/${repo.sha}/${path.split('/').map(encodeURIComponent).join('/')}${anchor}`
}
