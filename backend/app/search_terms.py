"""Turn code text and user questions into search terms that match each other.

The trick: code says `parse_repo_url` or `getRepoSummary`, people type "parse repo url".
So we index BOTH the whole identifier and its parts, and search for both too.
"""

import re

IDENTIFIER_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*|\d+")
# Splits camelCase and acronyms: "HTTPServerError" -> HTTP, Server, Error
CAMEL_RE = re.compile(r"[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+|\d+")

# Common question words. They'd match almost every chunk and only add noise.
STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for", "from",
    "how", "i", "if", "in", "is", "it", "of", "on", "or", "the", "this", "that", "to",
    "what", "when", "where", "which", "who", "why", "with", "code", "file", "function",
}


def split_identifier(word: str) -> list[str]:
    """parse_repo_url -> [parse, repo, url];  getRepoSummary -> [get, repo, summary]"""
    parts = []
    for piece in word.split("_"):
        parts.extend(p.lower() for p in CAMEL_RE.findall(piece))
    return parts


def expand_for_index(text: str) -> str:
    """Extra words to index next to the original text: the parts of compound identifiers."""
    extra = []
    for word in set(IDENTIFIER_RE.findall(text)):
        parts = split_identifier(word)
        if len(parts) > 1:
            extra.extend(parts)
    return " ".join(extra)


def build_match_query(question: str) -> str | None:
    """Build an FTS5 MATCH expression from free text, or None if nothing searchable is left.

    Every term is wrapped in double quotes, so characters like - : * ( or words like AND/NOT
    in the user's text are never read as FTS5 syntax.
    """
    terms: list[str] = []
    for word in IDENTIFIER_RE.findall(question):
        candidates = [word.lower()] + split_identifier(word)
        for t in candidates:
            if t not in STOPWORDS and len(t) > 1 and t not in terms:
                terms.append(t)
    if not terms:
        return None
    # OR: a chunk only needs some of the words; BM25 ranks chunks with more (and rarer) words higher.
    return " OR ".join(f'"{t}"' for t in terms)
