"""Prism analytics derivation — the Python mirror of src/lib/analytics.ts.

Every headline number on the /analytics page is computed from the real
token data and the real source tree, and this module recomputes those
numbers in Python so the seed generator (scripts/seed.py) can emit the
same snapshot as JSON and SQL without hardcoding the figures.

Rules, copied from the TypeScript originals (not from memory — the
docstrings quote the rule each function implements):

Token adoption
    A semantic token counts as used when some source file references
    it — either as its CSS variable (``--color-...``) or as one of the
    Tailwind utilities the token maps to in globals.css (``bg-surface``,
    ``text-ink``, ``border-line``, ``bg-brand``, ...). The ``@theme``
    mapping block itself is excluded: it lists every token by
    construction and would make adoption trivially 100%. The stem is
    derived from the token path: the trailing ``default`` is dropped,
    and the root segment is aliased to the utility name (surface ->
    surface, text -> ink, border -> line, interactive -> brand).
    Dimension and primitive tokens are not adoption-tracked: components
    reference semantic tokens only.

Component usage
    JSX usages (``<Button``, ``<Table``, ...) counted across the same
    file map. Toast has no JSX tag of its own — it is used via
    ``<ToastProvider>`` and the ``useToast()`` hook, so both are
    counted.

Theme coverage
    Per theme, the number of semantic tokens it overrides, over the
    27 semantic colour tokens. Light overrides nothing (0%), dark
    overrides 19, Sunset 11, Ocean 14, Forest 14.

Source files
    Only hand-written sources count: .tsx/.ts/.css under src/,
    excluding stories, tests, and the generated tokens.css (generated
    output is not usage). The ``__tests__`` directories are skipped
    wholesale.

Contrast data
    The canonical fixtures data/resolved-colors.json (74 tokens x 3
    themes) and data/contrast-table.json (34 pairs x 3 themes, ratios
    to 4 decimal places, AA threshold 4.5) are loaded here so the
    contrast check and the seed generator share one loader.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

# ---------------------------------------------------------------------------
# Tracked components and utility mapping (from analytics.ts)
# ---------------------------------------------------------------------------

#: Components tracked for usage counts (the library's 10).
TRACKED_COMPONENTS = (
    "Button",
    "Badge",
    "Card",
    "Input",
    "Select",
    "Table",
    "Modal",
    "Toast",
    "Tabs",
    "Progress",
)

#: Root-segment alias: semantic group -> Tailwind utility stem.
ROOT_ALIAS = {
    "surface": "surface",
    "text": "ink",
    "border": "line",
    "interactive": "brand",
    "success": "success",
    "warning": "warning",
    "danger": "danger",
    "info": "info",
}

#: Tailwind utility prefixes a token stem may appear under.
UTILITY_PREFIXES = (
    "bg",
    "text",
    "border",
    "ring",
    "outline",
    "divide",
    "decoration",
    "accent",
    "caret",
    "fill",
    "stroke",
    "from",
    "via",
    "to",
    "shadow",
)

#: The three themes the contrast fixtures cover.
CONTRAST_THEMES = ("light", "dark", "sunset")

#: WCAG 2.2 AA threshold for normal text.
AA_RATIO = 4.5

#: Theme display names, in the order the analytics page lists them.
THEME_DISPLAY = (
    ("light", "Light"),
    ("dark", "Dark"),
    ("sunset", "Sunset"),
    ("ocean", "Ocean"),
    ("forest", "Forest"),
)


# ---------------------------------------------------------------------------
# Rows
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class TokenAdoptionRow:
    path: str
    used: bool


@dataclass(frozen=True)
class ComponentUsageRow:
    name: str
    count: int


@dataclass(frozen=True)
class ThemeCoverageRow:
    id: str
    name: str
    overrides: int
    total: int
    percent: int


@dataclass(frozen=True)
class ContrastCheckRow:
    fg: str
    bg: str
    intent: str
    theme: str
    ratio: float
    passes_aa: bool


# ---------------------------------------------------------------------------
# Token stems and usage matching
# ---------------------------------------------------------------------------


def token_utility_stem(path: str) -> str:
    """Tailwind utility stem for a semantic colour token.

    ``color.surface.default`` -> ``"surface"``,
    ``color.text.muted`` -> ``"ink-muted"``,
    ``color.interactive.on`` -> ``"brand-on"``,
    ``color.success.text`` -> ``"success-text"``.
    """
    segments = path.split(".")[1:]  # drop the "color" root
    if not segments:
        return ""
    last = segments[-1]
    meaningful = segments[:-1] if last == "default" else segments
    if not meaningful:
        return ""
    root, *rest = meaningful
    aliased = ROOT_ALIAS.get(root, root)
    return "-".join([aliased, *rest])


def token_css_variable(path: str) -> str:
    """CSS variable name for a token path, e.g. ``--color-surface-default``."""
    return "--" + path.replace(".", "-")


def token_search_terms(path: str) -> list[str]:
    """Search terms for one token: its CSS variable and its utilities."""
    return [token_css_variable(path), token_utility_stem(path)]


def _utility_pattern(stem: str) -> "re.Pattern[str]":
    """Compiled matcher for ``<prefix>-<stem>`` utilities.

    Requires a non-word character before the prefix (so
    ``hover:bg-brand`` matches) and rejects a longer stem after it
    (so ``bg-surface`` does not match ``bg-surface-muted``).
    """
    prefixes = "|".join(UTILITY_PREFIXES)
    return re.compile(
        rf"(?:^|[^A-Za-z0-9_-])(?:{prefixes})-{re.escape(stem)}(?![A-Za-z0-9_-])",
        re.MULTILINE,
    )


def is_token_used(path: str, source: str) -> bool:
    """True when the combined source references the token.

    Either as its CSS variable or as a Tailwind utility built from its
    stem.
    """
    if token_css_variable(path) in source:
        return True
    stem = token_utility_stem(path)
    if not stem:
        return False
    return bool(_utility_pattern(stem).search(source))


# ---------------------------------------------------------------------------
# Source-tree loading
# ---------------------------------------------------------------------------


def strip_theme_blocks(css: str) -> str:
    """Remove ``@theme { ... }`` blocks from a CSS file.

    The @theme block in globals.css declares the token-to-utility
    mapping — it references every semantic token by construction, so
    counting it as usage would make adoption trivially 100%. What
    remains (the base layer, real var() references) is genuine usage.
    Braces nest, so the block end is found by depth counting.
    """
    out = css
    at = out.find("@theme")
    while at != -1:
        open_brace = out.find("{", at)
        if open_brace == -1:
            break
        depth = 0
        close = -1
        for i in range(open_brace, len(out)):
            if out[i] == "{":
                depth += 1
            elif out[i] == "}":
                depth -= 1
                if depth == 0:
                    close = i
                    break
        if close == -1:
            break
        out = out[:at] + out[close + 1 :]
        at = out.find("@theme")
    return out


def load_source_files(src_dir: Path, repo_root: Path | None = None) -> dict[str, str]:
    """Read the real source tree into a map of repo-relative path -> text.

    Only hand-written sources count: .tsx/.ts/.css under src/,
    excluding stories, tests, and the generated tokens.css. CSS files
    have their @theme blocks stripped before they are returned.
    """
    root = repo_root or src_dir.parent
    out: dict[str, str] = {}

    def walk(directory: Path) -> None:
        for entry in sorted(directory.iterdir()):
            if entry.is_dir():
                if entry.name == "__tests__":
                    continue
                walk(entry)
                continue
            if entry.suffix not in (".tsx", ".ts", ".css"):
                continue
            if entry.name.endswith(".stories.tsx"):
                continue
            if entry.name.endswith(".test.tsx") or entry.name.endswith(".test.ts"):
                continue
            if entry.name == "tokens.css":
                continue
            content = entry.read_text(encoding="utf-8")
            rel = str(entry.relative_to(root))
            out[rel] = strip_theme_blocks(content) if entry.suffix == ".css" else content

    walk(src_dir)
    return out


# ---------------------------------------------------------------------------
# Adoption, usage, coverage
# ---------------------------------------------------------------------------


def compute_token_adoption(
    semantic_paths: list[str], files: dict[str, str]
) -> tuple[list[TokenAdoptionRow], int, int, int]:
    """Adoption rows plus (used, total, percent) for semantic tokens.

    ``semantic_paths`` is the list of dotted semantic colour token
    paths (27 in this repo). Returns rows in the given order.
    """
    combined = "\n".join(files.values())
    rows = [
        TokenAdoptionRow(path=path, used=is_token_used(path, combined))
        for path in semantic_paths
    ]
    used = sum(1 for row in rows if row.used)
    total = len(rows)
    percent = round(used / total * 100) if total else 0
    return rows, used, total, percent


def count_component_usage(name: str, source: str) -> int:
    """Count JSX usages of one component name in the combined source."""
    if name == "Toast":
        provider = len(re.findall(r"<ToastProvider(?=[\s/>])", source))
        hook = len(re.findall(r"useToast\(", source))
        return provider + hook
    return len(re.findall(rf"<{re.escape(name)}(?=[\s/>])", source))


def compute_component_usage(
    files: dict[str, str], names: tuple[str, ...] = TRACKED_COMPONENTS
) -> list[ComponentUsageRow]:
    """Usage counts for each tracked component, in TRACKED_COMPONENTS order."""
    combined = "\n".join(files.values())
    return [
        ComponentUsageRow(name=name, count=count_component_usage(name, combined))
        for name in names
    ]


def compute_theme_coverage(
    semantic_total: int, themes: list[tuple[str, str, int]]
) -> list[ThemeCoverageRow]:
    """Coverage rows from (theme id, display name, override count)."""
    rows: list[ThemeCoverageRow] = []
    for theme_id, name, overrides in themes:
        percent = round(overrides / semantic_total * 100) if semantic_total else 0
        rows.append(
            ThemeCoverageRow(
                id=theme_id,
                name=name,
                overrides=overrides,
                total=semantic_total,
                percent=percent,
            )
        )
    return rows


def build_analytics_csv(
    adoption_rows: list[TokenAdoptionRow], usage_rows: list[ComponentUsageRow]
) -> str:
    """CSV of exactly the rows the analytics page summarises."""
    lines = ["section,token_or_component,used_or_count"]
    lines.extend(
        f"token adoption,{row.path},{'used' if row.used else 'unused'}"
        for row in adoption_rows
    )
    lines.extend(
        f"component usage,{row.name},{row.count}" for row in usage_rows
    )
    return "\n".join(lines) + "\n"


# ---------------------------------------------------------------------------
# Contrast fixtures
# ---------------------------------------------------------------------------


def load_resolved_colors(repo_root: Path) -> dict[str, dict[str, str]]:
    """Load data/resolved-colors.json: theme -> token name -> hex value.

    Token names use dashes (``color-text-default``), matching the
    built CSS variable names without the leading ``--``.
    """
    path = repo_root / "data" / "resolved-colors.json"
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError("resolved-colors.json must contain a JSON object.")
    return data


def load_contrast_table(repo_root: Path) -> dict:
    """Load data/contrast-table.json: 34 pairs x 3 themes + AA threshold."""
    path = repo_root / "data" / "contrast-table.json"
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict) or "pairs" not in data:
        raise ValueError("contrast-table.json must contain a 'pairs' list.")
    return data


def contrast_check_rows(table: dict) -> list[ContrastCheckRow]:
    """Expand the contrast table into one row per pair per theme (102)."""
    threshold = float(table.get("aaThreshold", AA_RATIO))
    rows: list[ContrastCheckRow] = []
    for pair in table["pairs"]:
        for theme in CONTRAST_THEMES:
            ratio = float(pair["ratios"][theme])
            rows.append(
                ContrastCheckRow(
                    fg=pair["fg"],
                    bg=pair["bg"],
                    intent=pair.get("intent", ""),
                    theme=theme,
                    ratio=ratio,
                    passes_aa=ratio >= threshold,
                )
            )
    return rows
