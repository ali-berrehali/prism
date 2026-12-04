#!/usr/bin/env python3
"""Prism analytics seed generator — emit the analytics snapshot the SQL
schema will load.

Usage:
    python3 scripts/seed.py [--repo PATH] [--out-json PATH]
        [--out-sql PATH] [--verify] [--quiet]

    python3 scripts/seed.py --verify

Outputs (defaults, relative to the repository root):

- ``data/analytics-seed.json`` — the analytics snapshot: token
  adoption rows, component usage rows, theme coverage rows, and
  contrast check rows, plus the summary figures.
- ``data/analytics-seed.sql`` — the same data as SQL INSERT
  statements, matching the table names documented for the schema:
  ``tokens``, ``token_adoption``, ``component_usage``,
  ``theme_coverage``, ``contrast_checks``.

Nothing here is hardcoded. Every figure is derived from the real
repo state, with the same rules as the TypeScript originals:

- Token adoption rows come from scanning the real src/ tree with the
  rules in src/lib/analytics.ts (CSS variable or Tailwind utility
  stem, @theme block excluded). Expected Phase 4 result: 23 of 27
  semantic tokens used; unused are success.on, warning.on, info.on,
  and text.inverse.
- Component usage rows come from counting JSX usages in the same
  scan (Toast via <ToastProvider> and useToast()). Expected
  result: 184 total — Button 51, Card 45, Badge 23, Toast 15,
  Input 14, Progress 9, Table 8, Select 7, Modal 6, Tabs 6.
  (Phase 4 was 182; the Phase 5 token-search feature added one
  <Input> and one <Badge> to src/, so the live total is 184. The
  db/ seed keeps the dated Phase 4 snapshot at 182.)
- Theme coverage rows come from counting the leaves in the real
  token files (light 0, dark 19, sunset 11, ocean 14, forest 14 over
  27 semantic tokens).
- Contrast check rows come from data/contrast-table.json: 34 pairs x
  3 themes = 102 checks, all passing AA, with the table's ratios.

``--verify`` asserts the derived numbers equal the documented
figures (Phase 4, as amended in Phase 5 by the token-search
feature) and exits non-zero on any mismatch, so the seed can never
silently drift away from the verified analytics page. The JSON also
carries the derived figures, so a reader can check them without
re-running the derivation.

Schema note: the statements match db/schema.sql exactly — tables
``tokens``, ``themes``, ``token_adoption``, ``component_usage``,
``theme_coverage``, ``contrast_checks`` with the schema's columns
(including ``snapshot_date`` on the dated tables and ``kind`` on
tokens). Every INSERT carries ``ON CONFLICT DO NOTHING``, like
db/seed.sql, so the file is safe to load repeatedly.

Examples:
    python3 scripts/seed.py
    python3 scripts/seed.py --verify
    python3 scripts/seed.py --out-json /tmp/seed.json --out-sql /tmp/seed.sql
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from prism_analytics import (  # noqa: E402
    THEME_DISPLAY,
    compute_component_usage,
    compute_theme_coverage,
    compute_token_adoption,
    contrast_check_rows,
    load_contrast_table,
    load_source_files,
)
from prism_tokens import (  # noqa: E402
    PRIMITIVE_COLOR_FILE,
    PRIMITIVE_DIMENSION_FILE,
    SEMANTIC_COLOR_FILE,
    SEMANTIC_DARK_FILE,
    THEME_FILES,
    load_token_set,
)

# ---------------------------------------------------------------------------
# Documented figures (docs/PLAN.md — Phase 4 as amended in Phase 5 by
# the token-search feature, which added one <Input> and one <Badge>
# to src/, moving live component usage 182 -> 184).
# The derivation must match these.
# ---------------------------------------------------------------------------

#: Expected unused semantic tokens (dotted paths, with the "color." root).
EXPECTED_UNUSED_TOKENS = (
    "color.success.on",
    "color.warning.on",
    "color.info.on",
    "color.text.inverse",
)

#: Expected adoption headline: 23 of 27 semantic tokens used (85%).
EXPECTED_ADOPTION_USED = 23
EXPECTED_ADOPTION_TOTAL = 27

#: Expected component usage counts (total 184).
EXPECTED_COMPONENT_USAGE = {
    "Button": 51,
    "Card": 45,
    "Badge": 23,
    "Toast": 15,
    "Input": 14,
    "Progress": 9,
    "Table": 8,
    "Select": 7,
    "Modal": 6,
    "Tabs": 6,
}
EXPECTED_USAGE_TOTAL = 184

#: Expected theme override counts over 27 semantic tokens.
EXPECTED_THEME_OVERRIDES = {
    "light": 0,
    "dark": 19,
    "sunset": 11,
    "ocean": 14,
    "forest": 14,
}

#: Expected contrast checks: 34 pairs x 3 themes, all passing AA.
EXPECTED_CONTRAST_CHECKS = 102

#: Default output paths, relative to the repository root.
DEFAULT_JSON_OUT = "data/analytics-seed.json"
DEFAULT_SQL_OUT = "data/analytics-seed.sql"

# ---------------------------------------------------------------------------
# SQL emission
# ---------------------------------------------------------------------------

#: Table -> ordered column names. These match db/schema.sql exactly
#: (including snapshot_date on the dated tables and kind on tokens).
#: The JSON snapshot rows carry the same keys plus a few extras
#: (source, usage_count, theme_name, percent, intent) for readers.
TABLE_COLUMNS = {
    "tokens": ("path", "kind", "type", "value"),
    "themes": ("id", "name", "is_builtin"),
    "token_adoption": ("snapshot_date", "token_path", "used"),
    "component_usage": ("snapshot_date", "component", "uses"),
    "theme_coverage": ("snapshot_date", "theme_id", "overrides", "total"),
    "contrast_checks": ("theme", "fg", "bg", "ratio", "passes_aa"),
}


def db_token_kind(rel_path: str) -> str:
    """db/schema.sql ``kind`` for a token file.

    Defining files map to the schema's enum (primitive / dimension /
    semantic); dark overrides and marketplace themes are not
    definitions, so they map to "override" and are excluded from the
    SQL ``tokens`` section (their values live in theme_overrides —
    see db/seed.sql).
    """
    if rel_path == PRIMITIVE_DIMENSION_FILE:
        return "dimension"
    if rel_path == SEMANTIC_COLOR_FILE:
        return "semantic"
    if rel_path == PRIMITIVE_COLOR_FILE:
        return "primitive"
    return "override"


def sql_literal(value: object) -> str:
    """Render one Python value as a SQL literal.

    Strings are single-quoted with embedded quotes doubled; booleans
    become 1/0; numbers pass through; None becomes NULL.
    """
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        # PostgreSQL boolean literals: 1/0 do NOT cast implicitly
        # in INSERT (integer -> boolean assignment fails), so emit
        # TRUE/FALSE.
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return repr(value)
    return "'" + str(value).replace("'", "''") + "'"


def insert_statement(table: str, row: dict) -> str:
    """One INSERT statement for ``row`` against ``table``.

    Idempotent (ON CONFLICT DO NOTHING), like db/seed.sql, so the
    file is safe to load repeatedly over db/schema.sql.
    """
    columns = TABLE_COLUMNS[table]
    values = ", ".join(sql_literal(row[column]) for column in columns)
    return (
        f"INSERT INTO {table} ({', '.join(columns)}) "
        f"VALUES ({values}) ON CONFLICT DO NOTHING;"
    )


def render_seed_sql(snapshot: dict) -> str:
    """Render the whole snapshot as SQL INSERT statements.

    Rows are emitted in dependency order (tokens first, then the
    tables that reference token paths), each section headed by a
    comment. The header records the schema assumption and the
    generation time so the file is self-describing.
    """
    lines: list[str] = []
    lines.append("-- Prism analytics seed data.")
    lines.append("-- Generated by scripts/seed.py from the real token")
    lines.append("-- files, the real src/ tree, and data/contrast-table.json.")
    lines.append("--")
    lines.append("-- The statements match db/schema.sql exactly and are")
    lines.append("-- idempotent (ON CONFLICT DO NOTHING), so this file is")
    lines.append("-- safe to load repeatedly over db/schema.sql. The")
    lines.append("-- tokens section holds only the 109 defining tokens;")
    lines.append("-- override values live in theme_overrides (db/seed.sql).")
    lines.append("-- Tables: tokens, themes, token_adoption,")
    lines.append("-- component_usage, theme_coverage, contrast_checks.")
    lines.append(f"-- Generated: {snapshot['generated_at']}")
    lines.append("")

    sections = (
        ("tokens", [row for row in snapshot["tokens"] if row["kind"] != "override"]),
        ("themes", snapshot["themes"]),
        ("token_adoption", snapshot["token_adoption"]),
        ("component_usage", snapshot["component_usage"]),
        ("theme_coverage", snapshot["theme_coverage"]),
        ("contrast_checks", snapshot["contrast_checks"]),
    )
    for table, rows in sections:
        lines.append(f"-- {table}: {len(rows)} rows")
        for row in rows:
            lines.append(insert_statement(table, row))
        lines.append("")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Derivation
# ---------------------------------------------------------------------------


def derive_snapshot(repo_root: Path) -> dict:
    """Derive the full analytics snapshot from the real repo state.

    Returns a JSON-serialisable dict with the five row sets plus the
    summary figures. Every number in it is computed, never written
    literally (the only literals are the theme display names and the
    table/column layout).
    """
    token_set = load_token_set(repo_root)
    semantic_paths = sorted(token_set.semantic_colors)
    semantic_total = len(semantic_paths)
    # Dated snapshot rows (token_adoption, component_usage,
    # theme_coverage) share one snapshot date: today, UTC.
    snapshot_date = datetime.now(timezone.utc).date().isoformat()

    # Token adoption + component usage: one scan of the real src/ tree.
    files = load_source_files(repo_root / "src", repo_root)
    adoption_rows, used, total, percent = compute_token_adoption(
        semantic_paths, files
    )
    usage_rows = compute_component_usage(files)
    usage_total = sum(row.count for row in usage_rows)

    # Theme coverage: leaf counts in the real override files.
    override_counts: dict[str, int] = {"light": 0}
    dark_entry = next(
        (f for f in token_set.files if f.rel_path == SEMANTIC_DARK_FILE), None
    )
    if dark_entry is not None:
        override_counts["dark"] = len(dark_entry.tokens)
    for rel in THEME_FILES:
        entry = next((f for f in token_set.files if f.rel_path == rel), None)
        theme_id = Path(rel).stem  # "sunset", "ocean", "forest"
        override_counts[theme_id] = len(entry.tokens) if entry else 0
    coverage_rows = compute_theme_coverage(
        semantic_total,
        [
            (theme_id, name, override_counts.get(theme_id, 0))
            for theme_id, name in THEME_DISPLAY
        ],
    )

    # Contrast checks: the canonical table, expanded per theme.
    table = load_contrast_table(repo_root)
    contrast_rows = contrast_check_rows(table)
    contrast_passing = sum(1 for row in contrast_rows if row.passes_aa)

    # Token rows for the tokens table: every token in the corpus, with
    # its source file and db kind, so the SQL load preserves
    # provenance. The SQL tokens section keeps only the 109 defining
    # rows (kind != "override"); the JSON keeps all 167.
    token_rows = [
        {
            "path": token.path,
            "kind": db_token_kind(entry.rel_path),
            "type": token.type,
            "value": token.value_text,
            "source": token.source_file,
        }
        for entry in token_set.files
        for token in sorted(entry.tokens.values(), key=lambda t: t.path)
    ]

    # Theme rows for the themes table: the five themes, with the
    # built-in flag matching db/schema.sql (ocean/forest are
    # marketplace community themes). theme_coverage references these,
    # so they must be emitted before it.
    theme_rows = [
        {
            "id": theme_id,
            "name": name,
            "is_builtin": theme_id in ("light", "dark", "sunset"),
        }
        for theme_id, name in THEME_DISPLAY
    ]

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "Derived from tokens/, src/, and data/contrast-table.json.",
        "summary": {
            "token_adoption": {
                "used": used,
                "total": total,
                "percent": percent,
                "unused": [row.path for row in adoption_rows if not row.used],
            },
            "component_usage_total": usage_total,
            "theme_coverage_average_percent": (
                round(
                    sum(row.percent for row in coverage_rows) / len(coverage_rows)
                )
                if coverage_rows
                else 0
            ),
            "contrast_checks": {
                "total": len(contrast_rows),
                "passing_aa": contrast_passing,
            },
        },
        "tokens": token_rows,
        "themes": theme_rows,
        "token_adoption": [
            {
                "snapshot_date": snapshot_date,
                "token_path": row.path,
                "used": row.used,
            }
            for row in adoption_rows
        ],
        "component_usage": [
            {
                "snapshot_date": snapshot_date,
                "component": row.name,
                # "uses" is the db column name; "usage_count" is kept
                # for JSON readers and the verify function.
                "uses": row.count,
                "usage_count": row.count,
            }
            for row in usage_rows
        ],
        "theme_coverage": [
            {
                "snapshot_date": snapshot_date,
                "theme_id": row.id,
                "theme_name": row.name,
                "overrides": row.overrides,
                "total": row.total,
                "percent": row.percent,
            }
            for row in coverage_rows
        ],
        "contrast_checks": [
            {
                "fg": row.fg,
                "bg": row.bg,
                "theme": row.theme,
                "ratio": row.ratio,
                "passes_aa": row.passes_aa,
                "intent": row.intent,
            }
            for row in contrast_rows
        ],
    }


def verify_against_phase4(snapshot: dict) -> list[str]:
    """Check the derived snapshot against the documented figures.

    The figures are Phase 4 as amended in Phase 5 (the token-search
    feature moved live component usage 182 -> 184). Returns a list
    of mismatch strings; empty means the derivation reproduces the
    documented figures exactly.
    """
    problems: list[str] = []
    summary = snapshot["summary"]

    adoption = summary["token_adoption"]
    if adoption["used"] != EXPECTED_ADOPTION_USED:
        problems.append(
            f"Token adoption used is {adoption['used']}, "
            f"expected {EXPECTED_ADOPTION_USED}."
        )
    if adoption["total"] != EXPECTED_ADOPTION_TOTAL:
        problems.append(
            f"Token adoption total is {adoption['total']}, "
            f"expected {EXPECTED_ADOPTION_TOTAL}."
        )
    unused = sorted(adoption["unused"])
    if unused != sorted(EXPECTED_UNUSED_TOKENS):
        problems.append(
            f"Unused tokens are {unused}, "
            f"expected {sorted(EXPECTED_UNUSED_TOKENS)}."
        )

    usage = {row["component"]: row["usage_count"] for row in snapshot["component_usage"]}
    for name, expected in EXPECTED_COMPONENT_USAGE.items():
        actual = usage.get(name)
        if actual != expected:
            problems.append(
                f"Component usage for {name} is {actual}, expected {expected}."
            )
    if summary["component_usage_total"] != EXPECTED_USAGE_TOTAL:
        problems.append(
            f"Component usage total is {summary['component_usage_total']}, "
            f"expected {EXPECTED_USAGE_TOTAL}."
        )

    coverage = {
        row["theme_id"]: row["overrides"] for row in snapshot["theme_coverage"]
    }
    for theme_id, expected in EXPECTED_THEME_OVERRIDES.items():
        actual = coverage.get(theme_id)
        if actual != expected:
            problems.append(
                f"Theme coverage overrides for {theme_id} are {actual}, "
                f"expected {expected}."
            )

    contrast = summary["contrast_checks"]
    if contrast["total"] != EXPECTED_CONTRAST_CHECKS:
        problems.append(
            f"Contrast checks total is {contrast['total']}, "
            f"expected {EXPECTED_CONTRAST_CHECKS}."
        )
    if contrast["passing_aa"] != EXPECTED_CONTRAST_CHECKS:
        problems.append(
            f"Contrast checks passing AA are {contrast['passing_aa']}, "
            f"expected {EXPECTED_CONTRAST_CHECKS}."
        )
    return problems


def render_text_report(snapshot: dict, problems: list[str]) -> str:
    """Human-readable summary of what was derived and written."""
    summary = snapshot["summary"]
    adoption = summary["token_adoption"]
    lines: list[str] = []
    lines.append("Prism analytics seed")
    lines.append("=" * 60)
    lines.append(
        f"Token adoption: {adoption['used']}/{adoption['total']} "
        f"({adoption['percent']}%)"
    )
    lines.append(f"  unused: {', '.join(adoption['unused'])}")
    lines.append(
        f"Component usage total: {summary['component_usage_total']}"
    )
    for row in snapshot["component_usage"]:
        lines.append(f"  {row['component']}: {row['usage_count']}")
    lines.append("Theme coverage:")
    for row in snapshot["theme_coverage"]:
        lines.append(
            f"  {row['theme_name']}: {row['overrides']}/{row['total']} "
            f"({row['percent']}%)"
        )
    contrast = summary["contrast_checks"]
    lines.append(
        f"Contrast checks: {contrast['passing_aa']}/{contrast['total']} pass AA"
    )
    lines.append(f"Token rows: {len(snapshot['tokens'])}")
    lines.append("")
    if problems:
        lines.append(f"PHASE 4 VERIFICATION FAILED ({len(problems)}):")
        for problem in problems:
            lines.append(f"  - {problem}")
    else:
        lines.append("Phase 4 verification: PASS — derived figures match docs/PLAN.md.")
    return "\n".join(lines) + "\n"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Generate the analytics seed (JSON + SQL) from the "
        "real token files, src/ tree, and contrast table."
    )
    parser.add_argument(
        "--repo",
        type=Path,
        default=None,
        help="Repository root (default: the parent of this script's directory).",
    )
    parser.add_argument(
        "--out-json",
        type=Path,
        default=None,
        help=f"JSON output path (default {DEFAULT_JSON_OUT}).",
    )
    parser.add_argument(
        "--out-sql",
        type=Path,
        default=None,
        help=f"SQL output path (default {DEFAULT_SQL_OUT}).",
    )
    parser.add_argument(
        "--verify",
        action="store_true",
        help="Also assert the derived figures equal the documented "
        "Phase 4 numbers; exit non-zero on any mismatch.",
    )
    parser.add_argument(
        "--quiet",
        action="store_true",
        help="Print only the verification line.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    repo_root = args.repo or Path(__file__).resolve().parent.parent
    json_out = args.out_json or repo_root / DEFAULT_JSON_OUT
    sql_out = args.out_sql or repo_root / DEFAULT_SQL_OUT

    try:
        snapshot = derive_snapshot(repo_root)
    except (FileNotFoundError, ValueError, json.JSONDecodeError) as exc:
        print(f"error: cannot derive seed data: {exc}", file=sys.stderr)
        return 2

    problems = verify_against_phase4(snapshot)

    json_out.parent.mkdir(parents=True, exist_ok=True)
    sql_out.parent.mkdir(parents=True, exist_ok=True)
    json_out.write_text(
        json.dumps(snapshot, indent=2) + "\n", encoding="utf-8"
    )
    sql_out.write_text(render_seed_sql(snapshot), encoding="utf-8")

    if args.quiet:
        if problems:
            print(f"Phase 4 verification: FAIL ({len(problems)} mismatches).")
        else:
            print("Phase 4 verification: PASS.")
    else:
        print(render_text_report(snapshot, problems), end="")
        print(f"Wrote {json_out}")
        print(f"Wrote {sql_out}")

    if args.verify and problems:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
