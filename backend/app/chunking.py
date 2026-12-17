"""Split source files into chunks with exact 1-based, inclusive line ranges.

Two strategies:
- chunk_by_lines: fixed-size windows that overlap. Works for any text.
- chunk_python:   one chunk per top-level function/class (methods if a class is big),
                  using Python's built-in `ast` module. Falls back to windows on syntax errors.
"""

import ast
from dataclasses import dataclass


@dataclass
class Chunk:
    start_line: int        # 1-based, inclusive
    end_line: int          # 1-based, inclusive
    content: str
    kind: str              # "window" | "module" | "function" | "class"
    symbol: str | None = None  # e.g. "RepoService.ingest"


def split_lines(text: str) -> list[str]:
    """Split on "\\n" only, the way GitHub numbers lines.

    str.splitlines() also splits on rarer characters (\\x0c, \\u2028, ...), which would
    shift our line numbers away from what the user sees on GitHub.
    """
    lines = text.split("\n")
    if lines and lines[-1] == "":  # a trailing newline doesn't start a new line
        lines.pop()
    return lines


def make_chunk(lines: list[str], start: int, end: int, kind: str, symbol: str | None = None) -> Chunk:
    return Chunk(start, end, "\n".join(lines[start - 1 : end]), kind, symbol)


def is_blank(lines: list[str], start: int, end: int) -> bool:
    return all(not line.strip() for line in lines[start - 1 : end])


# ---- strategy 1: fixed windows ------------------------------------------------

def chunk_by_lines(
    lines: list[str], size: int, overlap: int,
    start: int = 1, end: int | None = None, kind: str = "window", symbol: str | None = None,
) -> list[Chunk]:
    """Windows of `size` lines over lines[start..end]; each window repeats the last `overlap`
    lines of the previous one, so code cut at a boundary still appears whole somewhere."""
    end = len(lines) if end is None else end
    step = max(size - overlap, 1)
    chunks = []
    s = start
    while s <= end:
        e = min(s + size - 1, end)
        if not is_blank(lines, s, e):
            chunks.append(make_chunk(lines, s, e, kind, symbol))
        if e == end:
            break
        s += step
    return chunks


# ---- strategy 2: Python definitions -------------------------------------------

def node_start(node: ast.AST, lines: list[str]) -> int:
    """First line of a def/class, including decorators and comment lines directly above it."""
    start = min([node.lineno] + [d.lineno for d in getattr(node, "decorator_list", [])])
    while start > 1 and lines[start - 2].lstrip().startswith("#"):
        start -= 1
    return start


DEFS = (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)


def chunk_python(text: str, size: int, overlap: int, max_lines: int) -> list[Chunk]:
    lines = split_lines(text)
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return chunk_by_lines(lines, size, overlap)

    chunks: list[Chunk] = []

    def add_span(start: int, end: int, kind: str, symbol: str | None):
        """One chunk if it fits, otherwise windows over it that keep the same kind/symbol."""
        if start > end or is_blank(lines, start, end):
            return
        if end - start + 1 <= max_lines:
            chunks.append(make_chunk(lines, start, end, kind, symbol))
        else:
            chunks.extend(chunk_by_lines(lines, size, overlap, start, end, kind, symbol))

    def add_class(node: ast.ClassDef, start: int):
        # Small class: keep it whole. Big class: header + one chunk per method.
        if node.end_lineno - start + 1 <= max_lines:
            return add_span(start, node.end_lineno, "class", node.name)
        cursor = start
        for child in node.body:
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                child_start = node_start(child, lines)
                add_span(cursor, child_start - 1, "class", node.name)  # header / attributes
                add_span(child_start, child.end_lineno, "function", f"{node.name}.{child.name}")
                cursor = child.end_lineno + 1
        add_span(cursor, node.end_lineno, "class", node.name)

    cursor = 1  # first line not yet covered by a chunk
    for node in tree.body:
        if not isinstance(node, DEFS):
            continue
        start = node_start(node, lines)
        add_span(cursor, start - 1, "module", None)  # imports, constants, etc. before this def
        if isinstance(node, ast.ClassDef):
            add_class(node, start)
        else:
            add_span(start, node.end_lineno, "function", node.name)
        cursor = node.end_lineno + 1
    add_span(cursor, len(lines), "module", None)  # anything after the last def
    return chunks


# ---- entry point --------------------------------------------------------------

def chunk_file(text: str, language: str | None, size: int = 60, overlap: int = 10, max_lines: int = 100) -> list[Chunk]:
    if language == "Python":
        return chunk_python(text, size, overlap, max_lines)
    return chunk_by_lines(split_lines(text), size, overlap)
