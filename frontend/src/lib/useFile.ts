import { api } from './api'
import { linesFromChunks, outlineFromChunks } from './files'
import { useAsync } from './useAsync'

/** A file's text, rebuilt from its indexed chunks (the backend has no raw-file endpoint). */
export function useFile(repoId: number, path: string | null, lineCount?: number) {
  return useAsync(async (signal) => {
    if (!path) return null
    const chunks = await api.listChunks(repoId, { path, limit: 1000 }, signal)
    return {
      chunks,
      lines: linesFromChunks(chunks, lineCount),
      outline: outlineFromChunks(chunks),
      truncated: chunks.length >= 1000,
    }
  }, [repoId, path, lineCount])
}
