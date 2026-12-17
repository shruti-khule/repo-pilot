import httpx
from pathlib import Path
 
 
class GitHubError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message
 
 
class GitHubClient:
    def __init__(self, token: str | None = None, timeout: float = 10.0):
        headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        if token:
            headers["Authorization"] = f"Bearer {token}"
        self._client = httpx.AsyncClient(
            base_url="https://api.github.com",
            headers=headers,
            timeout=timeout,
            follow_redirects=True,
        )
 
    async def close(self) -> None:
        await self._client.aclose()
 
    async def _get(self, path: str, **params):
        r = await self._client.get(path, params=params)
        if r.status_code == 404:
            raise GitHubError(404, "Repository not found (or it is private and the token has no access)")
        if r.status_code == 429 or (r.status_code == 403 and r.headers.get("x-ratelimit-remaining") == "0"):
            raise GitHubError(429, "GitHub rate limit hit, try again later or set GITHUB_TOKEN")
        if r.status_code in (401, 403):
            raise GitHubError(r.status_code, "GitHub refused access: check GITHUB_TOKEN and its permissions")
        r.raise_for_status()
        return r.json()
 
    async def get_repo(self, owner: str, repo: str):
        return await self._get(f"/repos/{owner}/{repo}")
 
    async def get_languages(self, owner: str, repo: str):
        return await self._get(f"/repos/{owner}/{repo}/languages")
 
    async def get_contributors(self, owner: str, repo: str, limit: int = 10):
        return await self._get(f"/repos/{owner}/{repo}/contributors", per_page=limit)
 
    async def get_releases(self, owner: str, repo: str, limit: int = 5):
        return await self._get(f"/repos/{owner}/{repo}/releases", per_page=limit)

    async def get_commit_sha(self, owner: str, repo: str, ref: str) -> str:
        """Resolve a branch, tag or SHA to the full commit SHA."""
        commit = await self._get(f"/repos/{owner}/{repo}/commits/{ref}")
        return commit["sha"]

    async def download_tarball(self, owner: str, repo: str, sha: str, dest: Path, max_bytes: int) -> None:
        """Stream the repo's tarball at `sha` into the file `dest`.

        GitHub answers with a redirect to codeload.github.com, which follow_redirects handles.
        Streaming keeps memory flat even for big repos.
        """
        async with self._client.stream("GET", f"/repos/{owner}/{repo}/tarball/{sha}", timeout=120) as r:
            if r.status_code == 404:
                raise GitHubError(404, "Repository or commit not found")
            r.raise_for_status()
            written = 0
            with dest.open("wb") as f:
                async for chunk in r.aiter_bytes():
                    written += len(chunk)
                    if written > max_bytes:
                        raise GitHubError(413, f"Repository archive is larger than {max_bytes} bytes")
                    f.write(chunk)

 