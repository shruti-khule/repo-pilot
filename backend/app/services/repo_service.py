import asyncio
from urllib.parse import urlparse
 
from app.integrations.github_client import GitHubClient
from app.schemas import RepoSummary
 
 
def parse_repo_url(url: str) -> tuple[str, str]:
    parsed = urlparse(url)
    parts = parsed.path.strip("/").split("/")
    if parsed.netloc not in ("github.com", "www.github.com") or len(parts) < 2:
        raise ValueError("URL must look like https://github.com/owner/repo")
    return parts[0], parts[1].removesuffix(".git")
 
 
class RepoService:
    def __init__(self, github: GitHubClient):
        self.github = github
 
    async def get_repo_summary(self, url: str) -> RepoSummary:
        owner, repo = parse_repo_url(url)
        info, languages, contributors, releases = await asyncio.gather(
            self.github.get_repo(owner, repo),
            self.github.get_languages(owner, repo),
            self.github.get_contributors(owner, repo),
            self.github.get_releases(owner, repo),
        )
        return RepoSummary(
            name=info["full_name"],
            url=info["html_url"],
            description=info["description"],
            stars=info["stargazers_count"],
            forks=info["forks_count"],
            open_issues=info["open_issues_count"],
            license=(info.get("license") or {}).get("spdx_id"),
            default_branch=info["default_branch"],
            created_at=info["created_at"],
            last_pushed_at=info["pushed_at"],
            languages=languages,
            top_contributors=[c["login"] for c in contributors],
            latest_releases=[r["tag_name"] for r in releases],
        )
 