"""Find [n] citation markers in an answer and check them against the snippets we sent."""
import html
import re

from app.schemas import Citation, SearchHit

# [3]  or  [1, 4]  or  [2,5,7]
CITATION_RE = re.compile(r"\[(\d+(?:\s*,\s*\d+)*)\]")
# Code in the answer can contain things like items[0]; those are not citations.
FENCED_CODE_RE = re.compile(r"```.*?```", re.DOTALL)
INLINE_CODE_RE = re.compile(r"`[^`\n]*`")


# gpt-oss was trained on its own citation style, 【1†L1-L9】 or 【1】, and sometimes uses it
# despite the prompt. We rewrite those to [1]. Its L numbers are guesses, so we drop them.
NATIVE_CITATION_RE = re.compile(r"【\s*(\d+)[^】]*】")


def normalize_answer(answer: str) -> str:
    """Rewrite other citation styles to [n] and undo HTML escaping (&gt; -> >) some models add."""
    answer = NATIVE_CITATION_RE.sub(r"[\1]", answer)
    return html.unescape(answer)


def cited_numbers(answer: str) -> list[int]:
    """Every cited number, in order of first appearance, ignoring anything inside code."""
    prose = INLINE_CODE_RE.sub(" ", FENCED_CODE_RE.sub(" ", answer))
    seen: list[int] = []
    for match in CITATION_RE.finditer(prose):
        for part in match.group(1).split(","):
            n = int(part)
            if n not in seen:
                seen.append(n)
    return seen


def check_citations(answer: str, sources: list[SearchHit]) -> tuple[list[Citation], list[int]]:
    """Split the answer's citations into valid ones (pointing at a snippet we sent) and invalid numbers."""
    valid, invalid = [], []
    for n in cited_numbers(answer):
        if 1 <= n <= len(sources):
            hit = sources[n - 1]
            valid.append(Citation(
                number=n, chunk_id=hit.id, path=hit.path, start_line=hit.start_line, end_line=hit.end_line,
            ))
        else:
            invalid.append(n)
    return valid, invalid
