"""Python import graph: which file imports which, read with the standard `ast` module.

Pure functions only (no database, no I/O), so they are easy to test.
"""

import ast
from dataclasses import dataclass
from pathlib import PurePosixPath

# Folders that hold packages but are not part of the import name: src/requests/auth.py is
# imported as `requests.auth`.
SOURCE_ROOTS = ("src", "lib", "python")


@dataclass
class ImportEdge:
    src_path: str              # the file that contains the import statement
    dst_path: str | None       # the repo file it points at; None for stdlib / third-party
    module: str                # dotted name of the target (relative imports resolved)
    names: dict[str, str]      # `from m import a, b as c` -> {"a": "a", "b": "c"}  (name -> local name)
    module_ref: str | None     # how code refers to the whole module: `import numpy as np` -> "np",
                               # `import a.b` -> "a.b", `from pkg import mod` -> "mod"
    line: int


def module_names(path: str) -> list[str]:
    """Dotted names a file can be imported by. src/requests/auth.py -> requests.auth (and src.requests.auth)."""
    p = PurePosixPath(path)
    parts = list(p.with_suffix("").parts)
    if parts[-1] == "__init__":
        parts = parts[:-1]
    if not parts:
        return []
    names = [".".join(parts)]
    if len(parts) > 1 and parts[0] in SOURCE_ROOTS:
        names.append(".".join(parts[1:]))
    return names


def build_module_index(python_paths: list[str]) -> dict[str, str]:
    """Dotted module name -> repo file path."""
    index: dict[str, str] = {}
    for path in sorted(python_paths):  # sorted: deterministic winner if two files claim a name
        for name in module_names(path):
            index.setdefault(name, path)
    return index


def package_of(path: str) -> list[str]:
    """The package a file lives in, as name parts: app/services/x.py -> [app, services]."""
    parts = list(PurePosixPath(path).parent.parts)
    if parts and parts[0] in SOURCE_ROOTS:
        parts = parts[1:]
    return parts


def resolve_relative(src_path: str, module: str | None, level: int) -> str:
    """from ..x import y inside app/services/a.py -> app.x"""
    base = package_of(src_path)
    if level > 1:
        base = base[: len(base) - (level - 1)]
    return ".".join([*base, module] if module else base)


def find_module(name: str, index: dict[str, str]) -> str | None:
    """The repo file for a dotted module name, or None (stdlib, third-party, or a missing file).
    Exact match only: guessing a parent package would invent dependencies."""
    return index.get(name)


def parse_imports(src_path: str, source: str, index: dict[str, str]) -> list[ImportEdge]:
    """Every import in one file, including ones inside functions. Unparseable files give []."""
    try:
        tree = ast.parse(source)
    except (SyntaxError, ValueError):
        return []

    edges = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for a in node.names:
                edges.append(ImportEdge(
                    src_path, find_module(a.name, index), a.name, {}, a.asname or a.name, node.lineno,
                ))
        elif isinstance(node, ast.ImportFrom):
            module = (
                resolve_relative(src_path, node.module, node.level) if node.level else (node.module or "")
            )
            names: dict[str, str] = {}
            for a in node.names:
                # `from pkg import mod` can name a submodule, not a function: link to that file.
                sub = index.get(f"{module}.{a.name}") if a.name != "*" else None
                if sub:
                    edges.append(ImportEdge(
                        src_path, sub, f"{module}.{a.name}", {}, a.asname or a.name, node.lineno,
                    ))
                else:
                    names[a.name] = a.asname or a.name
            if names:
                edges.append(ImportEdge(src_path, find_module(module, index), module, names, None, node.lineno))

    # A file importing itself (e.g. `from . import x` in a package's __init__) isn't a dependency.
    return [e for e in edges if e.dst_path != src_path]


@dataclass
class Usage:
    line: int
    code: str


def find_usages(source: str, symbol: str, edge: ImportEdge) -> list[Usage]:
    """Lines in an importing file that use `symbol` through this import: as a bare (local) name
    after `from m import symbol`, or as `ref.symbol` after the whole module was imported."""
    try:
        tree = ast.parse(source)
    except (SyntaxError, ValueError):
        return []
    local = edge.names.get(symbol) or (symbol if "*" in edge.names else None)
    lines = source.split("\n")
    hits: set[int] = set()
    for node in ast.walk(tree):
        if local and isinstance(node, ast.Name) and node.id == local:
            hits.add(node.lineno)
        elif (
            edge.module_ref and isinstance(node, ast.Attribute) and node.attr == symbol
            and ast.unparse(node.value) == edge.module_ref
        ):
            hits.add(node.lineno)
    return [Usage(n, lines[n - 1].strip()) for n in sorted(hits)]
