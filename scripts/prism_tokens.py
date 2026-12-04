"""Prism token model — shared parsing, flattening, reference graph, and
validation helpers for the Python tooling in this directory.

This module mirrors the TypeScript token logic in src/lib/tokens.ts
(flattening DTCG trees into dotted paths) and src/lib/theme-validator.ts
(hex colour and {reference} shapes), reimplemented from scratch in
Python so the linter, the contrast check, and the seed generator all
work from one definition of what a token file is.

A token file is a DTCG-shaped JSON document: nested groups whose
leaves are objects carrying ``$type`` and ``$value``. Keys starting
with ``$`` (``$description``, ``$type``, ``$value``) are metadata, not
tokens. A leaf value is either a literal (a hex colour, a CSS length,
a number, a font stack) or a reference of the form ``{path.to.token}``
pointing at another token in the same merged tree.

The files this module knows about, relative to the repository root:

    tokens/primitives/color.json      raw colour values (no meaning)
    tokens/primitives/dimension.json  spacing, radius, type primitives
    tokens/semantic/color.json        light-theme semantic aliases
    tokens/semantic/color.dark.json   dark-theme semantic overrides
    tokens/themes/sunset.json         Sunset brand theme overrides
    tokens/themes/ocean.json          Ocean community theme overrides
    tokens/themes/forest.json         Forest community theme overrides

Nothing in here reads the built CSS or the TypeScript sources; it
works from the JSON token sources only, which is what a linter should
do.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

# ---------------------------------------------------------------------------
# Shapes
# ---------------------------------------------------------------------------

#: A hex colour: #rgb, #rrggbb, or #rrggbbaa.
HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")

#: A whole-value reference: the entire $value is "{dotted.path}".
REFERENCE_RE = re.compile(r"^\{([a-z0-9]+(?:\.[a-z0-9]+)*)\}$")

#: One segment of a dotted token path: lowercase letters, digits, dash.
NAME_SEGMENT_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")

#: A CSS length: a number with an optional unit, as stored in the
#: dimension primitives ("24px", "0px", "9999px").
CSS_LENGTH_RE = re.compile(r"^-?\d+(?:\.\d+)?(px|rem|em|%|vh|vw|ch|ex|pt)?$")

#: A plain number, as a JSON number or a numeric string ("1.5", "700").
NUMERIC_RE = re.compile(r"^-?\d+(?:\.\d+)?$")

#: Font-weight keywords accepted alongside numeric weights.
FONT_WEIGHT_KEYWORDS = {"normal", "bold", "bolder", "lighter"}

#: The $type values the token sources use, and what each one allows.
KNOWN_TYPES = {
    "color",
    "dimension",
    "number",
    "fontFamily",
    "fontWeight",
}

#: Token source files, in load order, relative to the repository root.
PRIMITIVE_COLOR_FILE = "tokens/primitives/color.json"
PRIMITIVE_DIMENSION_FILE = "tokens/primitives/dimension.json"
SEMANTIC_COLOR_FILE = "tokens/semantic/color.json"
SEMANTIC_DARK_FILE = "tokens/semantic/color.dark.json"
THEME_FILES = (
    "tokens/themes/sunset.json",
    "tokens/themes/ocean.json",
    "tokens/themes/forest.json",
)

#: Every token file the linter covers, in a stable order.
ALL_TOKEN_FILES = (
    PRIMITIVE_COLOR_FILE,
    PRIMITIVE_DIMENSION_FILE,
    SEMANTIC_COLOR_FILE,
    SEMANTIC_DARK_FILE,
) + THEME_FILES

#: Short kind labels used in reports, keyed by file path.
FILE_KINDS = {
    PRIMITIVE_COLOR_FILE: "primitive colour",
    PRIMITIVE_DIMENSION_FILE: "primitive dimension",
    SEMANTIC_COLOR_FILE: "semantic colour (light)",
    SEMANTIC_DARK_FILE: "semantic colour (dark overrides)",
    "tokens/themes/sunset.json": "theme (sunset)",
    "tokens/themes/ocean.json": "theme (ocean)",
    "tokens/themes/forest.json": "theme (forest)",
}


# ---------------------------------------------------------------------------
# Data types
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Token:
    """One flattened token leaf."""

    path: str
    type: str
    value: object  # str | int | float, as written in the JSON source
    source_file: str  # repo-relative path of the file that defines it
    source_kind: str  # human label, e.g. "semantic colour (light)"

    @property
    def value_text(self) -> str:
        """The $value as a string, for reference and colour checks."""
        return str(self.value)

    @property
    def is_reference(self) -> bool:
        return isinstance(self.value, str) and bool(REFERENCE_RE.match(self.value))

    @property
    def reference_target(self) -> str | None:
        """The dotted path this token references, or None."""
        if isinstance(self.value, str):
            match = REFERENCE_RE.match(self.value)
            if match:
                return match.group(1)
        return None

    @property
    def is_literal_hex(self) -> bool:
        return isinstance(self.value, str) and bool(HEX_COLOR_RE.match(self.value))


@dataclass
class Finding:
    """One lint finding: an error, a warning, or an informational note."""

    severity: str  # "error" | "warning" | "info"
    code: str  # stable machine-readable code, e.g. "unresolved-reference"
    message: str
    file: str = ""  # repo-relative file the finding belongs to
    path: str = ""  # dotted token path, when the finding is about one token

    def __str__(self) -> str:
        location = self.file
        if self.path:
            location = f"{location} :: {self.path}" if location else self.path
        return f"[{self.severity.upper()}] {self.code}: {self.message}" + (
            f" ({location})" if location else ""
        )


@dataclass
class TokenFile:
    """One parsed token file: its raw tree and its flattened leaves."""

    rel_path: str
    kind: str
    raw: dict
    tokens: dict[str, Token] = field(default_factory=dict)


@dataclass
class TokenSet:
    """The whole token corpus: every file, plus merged lookup tables."""

    files: list[TokenFile]
    by_path: dict[str, Token] = field(default_factory=dict)
    primitive_colors: dict[str, Token] = field(default_factory=dict)
    semantic_colors: dict[str, Token] = field(default_factory=dict)

    @property
    def all_paths(self) -> set[str]:
        return set(self.by_path)

    @property
    def reference_targets(self) -> set[str]:
        """Every path a {reference} may legally point at."""
        return set(self.by_path)


# ---------------------------------------------------------------------------
# Loading and flattening
# ---------------------------------------------------------------------------


def load_json_file(path: Path) -> dict:
    """Read a JSON file, raising a clear error when it is not an object."""
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError(f"Token file {path} must contain a JSON object.")
    return data


def flatten_tree(
    node: dict, prefix: str, source_file: str, source_kind: str
) -> dict[str, Token]:
    """Flatten a DTCG tree into dotted-path leaves.

    Mirrors ``flatten`` in src/lib/tokens.ts: keys starting with ``$``
    are metadata and are skipped; a node carrying ``$value`` is a leaf;
    anything else recurses. A leaf without ``$type`` is still kept,
    with type ``"unknown"``, so the type check can flag it.
    """
    out: dict[str, Token] = {}
    for key, value in node.items():
        if key.startswith("$"):
            continue
        path = f"{prefix}.{key}" if prefix else key
        if isinstance(value, dict) and "$value" in value:
            out[path] = Token(
                path=path,
                type=str(value.get("$type", "unknown")),
                value=value["$value"],
                source_file=source_file,
                source_kind=source_kind,
            )
        elif isinstance(value, dict):
            out.update(flatten_tree(value, path, source_file, source_kind))
        else:
            # A non-object, non-leaf value is malformed token data; keep
            # it as a leaf-shaped record so the validator can report it.
            out[path] = Token(
                path=path,
                type="unknown",
                value=value,
                source_file=source_file,
                source_kind=source_kind,
            )
    return out


def load_token_set(repo_root: Path) -> TokenSet:
    """Load every token file under ``repo_root`` into one TokenSet.

    Files are loaded in ALL_TOKEN_FILES order; later files may override
    earlier paths in ``by_path`` (a dark override replaces the light
    value for the same semantic path), which is how the merged tree
    behaves in the TypeScript compiler as well. Each file keeps its
    own ``tokens`` map, so per-file checks still see the originals.
    """
    files: list[TokenFile] = []
    by_path: dict[str, Token] = {}
    primitive_colors: dict[str, Token] = {}
    semantic_colors: dict[str, Token] = {}

    for rel in ALL_TOKEN_FILES:
        full = repo_root / rel
        if not full.is_file():
            raise FileNotFoundError(f"Token file missing: {rel}")
        raw = load_json_file(full)
        kind = FILE_KINDS.get(rel, "token file")
        tokens = flatten_tree(raw, "", rel, kind)
        files.append(TokenFile(rel_path=rel, kind=kind, raw=raw, tokens=tokens))
        by_path.update(tokens)
        if rel == PRIMITIVE_COLOR_FILE:
            primitive_colors = dict(tokens)
        elif rel == SEMANTIC_COLOR_FILE:
            semantic_colors = dict(tokens)

    return TokenSet(
        files=files,
        by_path=by_path,
        primitive_colors=primitive_colors,
        semantic_colors=semantic_colors,
    )


def semantic_paths(token_set: TokenSet) -> set[str]:
    """Dotted paths of the light semantic colour tokens."""
    return set(token_set.semantic_colors)


def theme_file(token_set: TokenSet, rel_path: str) -> TokenFile | None:
    """The loaded TokenFile for one repo-relative path, or None."""
    for entry in token_set.files:
        if entry.rel_path == rel_path:
            return entry
    return None


# ---------------------------------------------------------------------------
# Reference graph
# ---------------------------------------------------------------------------


def reference_graph(token_set: TokenSet) -> dict[str, str]:
    """Map every referencing token path to the path it points at.

    Only whole-value references count (``"{color.neutral.200}"``). A
    reference to a path that does not exist is still recorded here;
    the unresolved-reference check reports it separately.
    """
    graph: dict[str, str] = {}
    for token in token_set.by_path.values():
        target = token.reference_target
        if target is not None:
            graph[token.path] = target
    return graph


def find_reference_cycles(graph: dict[str, str]) -> list[list[str]]:
    """Find every reference cycle in the graph, as ordered path lists.

    Each returned cycle is a list of paths in reference order, with the
    first path repeated at the end to close the loop, e.g.
    ``["color.a", "color.b", "color.a"]``. A token that references
    itself is a one-step cycle. The search is deterministic: nodes are
    visited in sorted order and each distinct cycle is reported once.
    """
    cycles: list[list[str]] = []
    seen_cycles: set[tuple[str, ...]] = set()
    state: dict[str, int] = {}  # 0 = unvisited, 1 = on stack, 2 = done
    stack: list[str] = []

    def visit(node: str) -> None:
        state[node] = 1
        stack.append(node)
        target = graph.get(node)
        if target is not None and target in graph:
            if state.get(target, 0) == 1:
                # Found a cycle: the slice of the stack from the target
                # back to the top, closed by repeating the target.
                start = stack.index(target)
                cycle = stack[start:] + [target]
                key = tuple(cycle)
                if key not in seen_cycles:
                    seen_cycles.add(key)
                    cycles.append(cycle)
            elif state.get(target, 0) == 0:
                visit(target)
        stack.pop()
        state[node] = 2

    for node in sorted(graph):
        if state.get(node, 0) == 0:
            visit(node)
    return cycles


def resolve_token_value(
    path: str, token_set: TokenSet, _seen: frozenset[str] | None = None
) -> str:
    """Resolve a token path to its final literal value.

    Follows {reference} chains until a literal is reached. Raises
    ``KeyError`` for an unknown path and ``ValueError`` for a cycle,
    mirroring the errors the TypeScript compiler throws.
    """
    seen = _seen or frozenset()
    if path in seen:
        chain = " -> ".join([*sorted(seen), path])
        raise ValueError(f"Circular token reference: {chain}")
    token = token_set.by_path.get(path)
    if token is None:
        raise KeyError(f"Unresolved token reference: {{{path}}}")
    target = token.reference_target
    if target is None:
        return token.value_text
    return resolve_token_value(target, token_set, seen | {path})


# ---------------------------------------------------------------------------
# Value and naming validation
# ---------------------------------------------------------------------------


def validate_token_name(path: str) -> list[str]:
    """Naming-convention problems for one dotted token path.

    Paths must be lowercase dotted segments with no spaces, no empty
    segments, and no leading or trailing dots. Numeric segments such
    as ``100`` are fine; a segment may contain a dash.
    """
    problems: list[str] = []
    if not path:
        return ["Token path is empty."]
    if path != path.lower():
        problems.append(f'Token path "{path}" is not lowercase.')
    if " " in path:
        problems.append(f'Token path "{path}" contains a space.')
    if path.startswith(".") or path.endswith(".") or ".." in path:
        problems.append(f'Token path "{path}" has an empty segment.')
    for segment in path.split("."):
        if segment and not NAME_SEGMENT_RE.match(segment):
            problems.append(
                f'Token path "{path}" has an invalid segment "{segment}".'
            )
    return problems


def validate_leaf_value(token: Token) -> list[str]:
    """Type/value problems for one token leaf, per its $type.

    - ``color``: a hex colour or a {reference}. Anything else is an
      error, because a colour token that is neither cannot render.
    - ``dimension``: a number, or a CSS length string such as "24px".
      The real dimension primitives store lengths as strings, so a
      bare number and a "Npx" string are both accepted.
    - ``number``: a JSON number or a numeric string ("1.5").
    - ``fontWeight``: a numeric weight (100-900) or a keyword.
    - ``fontFamily``: any non-empty string.
    - anything else: an unknown $type.
    """
    problems: list[str] = []
    value = token.value
    if token.type not in KNOWN_TYPES:
        problems.append(
            f'Unknown $type "{token.type}" for token "{token.path}".'
        )
        return problems

    if token.type == "color":
        if isinstance(value, str):
            if REFERENCE_RE.match(value) or HEX_COLOR_RE.match(value):
                return problems
            problems.append(
                f'Colour token "{token.path}" has value "{value}", '
                "which is neither a hex colour nor a {reference}."
            )
        else:
            problems.append(
                f'Colour token "{token.path}" has a non-string value '
                f"{value!r}."
            )
    elif token.type == "dimension":
        if isinstance(value, (int, float)):
            return problems
        if isinstance(value, str) and CSS_LENGTH_RE.match(value):
            return problems
        problems.append(
            f'Dimension token "{token.path}" has value "{value}", '
            'which is not a number or a CSS length such as "24px".'
        )
    elif token.type == "number":
        if isinstance(value, (int, float)):
            return problems
        if isinstance(value, str) and NUMERIC_RE.match(value):
            return problems
        problems.append(
            f'Number token "{token.path}" has value "{value}", '
            "which is not numeric."
        )
    elif token.type == "fontWeight":
        if isinstance(value, int) and 100 <= value <= 900:
            return problems
        if isinstance(value, str):
            if value in FONT_WEIGHT_KEYWORDS:
                return problems
            if NUMERIC_RE.match(value) and 100 <= int(float(value)) <= 900:
                return problems
        problems.append(
            f'Font-weight token "{token.path}" has value "{value}", '
            "which is not a weight from 100 to 900 or a keyword."
        )
    elif token.type == "fontFamily":
        if isinstance(value, str) and value.strip():
            return problems
        problems.append(
            f'Font-family token "{token.path}" has an empty value.'
        )
    return problems


# ---------------------------------------------------------------------------
# Corpus-wide checks
# ---------------------------------------------------------------------------


def find_unresolved_references(token_set: TokenSet) -> list[Finding]:
    """Every {reference} that points at a path that does not exist."""
    findings: list[Finding] = []
    for token in sorted(token_set.by_path.values(), key=lambda t: t.path):
        target = token.reference_target
        if target is not None and target not in token_set.by_path:
            findings.append(
                Finding(
                    severity="error",
                    code="unresolved-reference",
                    message=(
                        f'Token "{token.path}" references "{{{target}}}", '
                        "which does not exist."
                    ),
                    file=token.source_file,
                    path=token.path,
                )
            )
    return findings


def find_duplicate_literal_values(token_set: TokenSet) -> list[Finding]:
    """Literal hex values in semantic/theme files that copy a primitive.

    A semantic or theme token whose literal value equals a primitive
    colour value should reference that primitive instead, so a palette
    change propagates. Literals that match no primitive are genuine
    theme-specific values and are not flagged.
    """
    primitive_by_value: dict[str, str] = {}
    for token in token_set.primitive_colors.values():
        if token.is_literal_hex:
            primitive_by_value.setdefault(token.value_text.lower(), token.path)

    findings: list[Finding] = []
    for entry in token_set.files:
        if entry.rel_path in (PRIMITIVE_COLOR_FILE, PRIMITIVE_DIMENSION_FILE):
            continue
        for token in sorted(entry.tokens.values(), key=lambda t: t.path):
            if not token.is_literal_hex:
                continue
            match = primitive_by_value.get(token.value_text.lower())
            if match is not None:
                findings.append(
                    Finding(
                        severity="warning",
                        code="duplicate-literal-value",
                        message=(
                            f'Token "{token.path}" repeats primitive '
                            f'"{match}" literally as "{token.value_text}"; '
                            f"use {{{match}}} instead."
                        ),
                        file=token.source_file,
                        path=token.path,
                    )
                )
    return findings


def find_unused_primitives(token_set: TokenSet) -> list[Token]:
    """Primitive colours no semantic token or theme ever references.

    Mirrors the unused-token idea in src/lib/analytics.ts, but at the
    primitive level: a primitive colour only earns its place when some
    semantic token or theme override points at it. Dimension
    primitives are not tracked here — components reference semantic
    colour tokens only, and dimensions are consumed through CSS.
    """
    referenced: set[str] = set()
    for entry in token_set.files:
        if entry.rel_path in (PRIMITIVE_COLOR_FILE, PRIMITIVE_DIMENSION_FILE):
            continue
        for token in entry.tokens.values():
            target = token.reference_target
            if target is not None:
                referenced.add(target)
    return [
        token
        for path, token in sorted(token_set.primitive_colors.items())
        if path not in referenced
    ]


def validate_theme_data(
    data: object,
    semantic: set[str],
    references: set[str],
    file_label: str,
) -> list[Finding]:
    """Validate one parsed theme JSON value, mirroring theme-validator.ts.

    A theme is a DTCG-shaped object whose leaves are semantic token
    overrides: every leaf path must be an existing semantic token, and
    every value must be a hex colour or a {reference} to a known
    token. Unknown keys, bad colours, bad references, and non-colour
    $types are all errors naming the bad key.
    """
    findings: list[Finding] = []
    if not isinstance(data, dict):
        return [
            Finding(
                severity="error",
                code="theme-not-object",
                message="Theme must be a JSON object.",
                file=file_label,
            )
        ]

    groups = [(key, value) for key, value in data.items() if not key.startswith("$")]
    if not groups:
        return [
            Finding(
                severity="error",
                code="theme-empty",
                message="Theme overrides no tokens.",
                file=file_label,
            )
        ]

    leaf_count = 0

    def walk(node: object, path: str) -> None:
        nonlocal leaf_count
        if not isinstance(node, dict):
            findings.append(
                Finding(
                    severity="error",
                    code="theme-bad-value",
                    message=f'Bad value at "{path}": expected an object.',
                    file=file_label,
                    path=path,
                )
            )
            return
        if "$value" in node:
            leaf_count += 1
            value = node.get("$value")
            node_type = node.get("$type")
            if node_type is not None and node_type != "color":
                findings.append(
                    Finding(
                        severity="error",
                        code="theme-bad-type",
                        message=(
                            f'Bad type at "{path}": expected "color", '
                            f"got {json.dumps(node_type)}."
                        ),
                        file=file_label,
                        path=path,
                    )
                )
            if path not in semantic:
                findings.append(
                    Finding(
                        severity="error",
                        code="theme-unknown-token",
                        message=f'Unknown token "{path}": not a semantic token.',
                        file=file_label,
                        path=path,
                    )
                )
                return
            if not isinstance(value, str):
                findings.append(
                    Finding(
                        severity="error",
                        code="theme-bad-value",
                        message=(
                            f'Bad value at "{path}": expected a colour '
                            f"string, got {json.dumps(value)}."
                        ),
                        file=file_label,
                        path=path,
                    )
                )
                return
            match = REFERENCE_RE.match(value)
            if match:
                if match.group(1) not in references:
                    findings.append(
                        Finding(
                            severity="error",
                            code="theme-bad-reference",
                            message=(
                                f'Bad reference at "{path}": '
                                f'"{{{match.group(1)}}}" is not a known token.'
                            ),
                            file=file_label,
                            path=path,
                        )
                    )
                return
            if not HEX_COLOR_RE.match(value):
                findings.append(
                    Finding(
                        severity="error",
                        code="theme-bad-colour",
                        message=(
                            f'Bad colour at "{path}": "{value}" is not a '
                            "hex colour or {reference}."
                        ),
                        file=file_label,
                        path=path,
                    )
                )
            return
        for key, child in node.items():
            if key.startswith("$"):
                continue
            walk(child, f"{path}.{key}" if path else key)

    for key, group in groups:
        walk(group, key)

    if leaf_count == 0:
        findings.append(
            Finding(
                severity="error",
                code="theme-empty",
                message="Theme overrides no tokens.",
                file=file_label,
            )
        )
    return findings
