#!/usr/bin/env python3
"""Prism token linter — lint the real DTCG token files.

Usage:
    python3 scripts/token_lint.py [--repo PATH] [--json] [--quiet]

    python3 scripts/token_lint.py --json > lint-report.json

Checks, all against the real files under tokens/:

1.  Reference resolution — every ``{reference}`` in every token file
    must resolve to an existing token path. Unresolved references are
    errors.
2.  Reference cycles — a reference chain that loops back on itself is
    an error, reported with the full cycle path (``a -> b -> a``).
3.  Leaf types — every leaf must carry a valid ``$type`` for its value:
    colour leaves must be a hex colour or a reference, dimension
    leaves a number or a CSS length, number leaves numeric, and so on
    (see ``validate_leaf_value`` in prism_tokens.py). Bad types and
    bad values are errors.
4.  Naming conventions — dotted paths must be lowercase, with no
    spaces and no empty segments. Violations are errors.
5.  Duplicate literal values — a semantic or theme token whose literal
    hex value copies a primitive colour should reference that
    primitive instead. These are warnings: the value is valid, but a
    palette change would not propagate to it.
6.  Unused primitives — a primitive colour no semantic token or theme
    ever references is reported (informational: an unused primitive is
    dead weight in the palette, not a breakage). This mirrors the
    unused-token idea in src/lib/analytics.ts, at the primitive level.
7.  Theme validation — every leaf in the dark overrides and in each
    theme file under tokens/themes/ must be an existing semantic token
    path, and its value must be a hex colour or a valid {reference}.
    Unknown keys, bad colours, and bad references are errors, with
    the same rules as src/lib/theme-validator.ts.

Output is a human-readable report by default, or JSON with ``--json``
(machine-readable: counts plus a flat findings list). Exit status is
0 when there are no errors (warnings and informational notes do not
fail the lint), 1 when any error is present, and 2 for usage or
input problems such as a missing token file.

Examples:
    python3 scripts/token_lint.py
    python3 scripts/token_lint.py --repo ~/workspace/project6-design-system
    python3 scripts/token_lint.py --json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

# The linter is run as scripts/token_lint.py, so its own directory is
# on sys.path already; the import below also works when pytest imports
# this module from the scripts/ directory.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from prism_tokens import (  # noqa: E402
    ALL_TOKEN_FILES,
    FILE_KINDS,
    SEMANTIC_DARK_FILE,
    THEME_FILES,
    Finding,
    TokenSet,
    find_duplicate_literal_values,
    find_reference_cycles,
    find_unresolved_references,
    find_unused_primitives,
    load_token_set,
    reference_graph,
    semantic_paths,
    validate_leaf_value,
    validate_theme_data,
    validate_token_name,
)


def lint_token_set(token_set: TokenSet) -> tuple[list[Finding], list[str]]:
    """Run every check over a loaded TokenSet.

    Returns ``(findings, unused_primitive_paths)``. Findings are
    sorted deterministically: errors first, then warnings, then info,
    each group ordered by file and token path.
    """
    findings: list[Finding] = []

    # --- 3 + 4: leaf types and naming, per file, per token. --------
    for entry in token_set.files:
        for token in sorted(entry.tokens.values(), key=lambda t: t.path):
            for problem in validate_token_name(token.path):
                findings.append(
                    Finding(
                        severity="error",
                        code="bad-token-name",
                        message=problem,
                        file=token.source_file,
                        path=token.path,
                    )
                )
            for problem in validate_leaf_value(token):
                findings.append(
                    Finding(
                        severity="error",
                        code="bad-token-value",
                        message=problem,
                        file=token.source_file,
                        path=token.path,
                    )
                )

    # --- 1: unresolved references. ----------------------------------
    findings.extend(find_unresolved_references(token_set))

    # --- 2: reference cycles. ---------------------------------------
    for cycle in find_reference_cycles(reference_graph(token_set)):
        chain = " -> ".join(cycle)
        findings.append(
            Finding(
                severity="error",
                code="reference-cycle",
                message=f"Reference cycle: {chain}.",
                path=cycle[0],
            )
        )

    # --- 5: duplicate literal values (warnings). --------------------
    findings.extend(find_duplicate_literal_values(token_set))

    # --- 7: theme validation (dark overrides + community themes). ---
    semantic = semantic_paths(token_set)
    references = token_set.reference_targets
    for rel in (SEMANTIC_DARK_FILE,) + THEME_FILES:
        entry = next((f for f in token_set.files if f.rel_path == rel), None)
        if entry is None:
            continue
        findings.extend(
            validate_theme_data(entry.raw, semantic, references, rel)
        )

    # --- 6: unused primitives (informational). ----------------------
    unused = find_unused_primitives(token_set)
    for token in unused:
        findings.append(
            Finding(
                severity="info",
                code="unused-primitive",
                message=(
                    f'Primitive colour "{token.path}" is never referenced '
                    "by any semantic token or theme."
                ),
                file=token.source_file,
                path=token.path,
            )
        )

    severity_rank = {"error": 0, "warning": 1, "info": 2}
    findings.sort(
        key=lambda f: (severity_rank[f.severity], f.file, f.path, f.code)
    )
    unused_paths = [token.path for token in unused]
    return findings, unused_paths


def summarise(findings: list[Finding]) -> dict[str, int]:
    """Count findings by severity and by code."""
    counts = {"errors": 0, "warnings": 0, "info": 0, "total": len(findings)}
    for finding in findings:
        if finding.severity == "error":
            counts["errors"] += 1
        elif finding.severity == "warning":
            counts["warnings"] += 1
        else:
            counts["info"] += 1
    return counts


def render_text_report(
    repo_root: Path,
    token_set: TokenSet,
    findings: list[Finding],
    unused_paths: list[str],
) -> str:
    """Human-readable report: one section per severity, then a summary."""
    counts = summarise(findings)
    total_tokens = sum(len(entry.tokens) for entry in token_set.files)
    lines: list[str] = []
    lines.append("Prism token lint")
    lines.append("=" * 60)
    lines.append(f"Repo: {repo_root}")
    lines.append(
        f"Files checked: {len(token_set.files)} "
        f"({', '.join(ALL_TOKEN_FILES)})"
    )
    lines.append(f"Tokens checked: {total_tokens}")
    lines.append("")

    for severity in ("error", "warning", "info"):
        group = [f for f in findings if f.severity == severity]
        if not group:
            continue
        lines.append(f"{severity.upper()}S ({len(group)}):")
        for finding in group:
            location = finding.file
            if finding.path:
                location = f"{location} :: {finding.path}" if location else finding.path
            lines.append(f"  - [{finding.code}] {finding.message}")
            if location:
                lines.append(f"    at {location}")
        lines.append("")

    if unused_paths:
        lines.append(
            f"Unused primitives: {len(unused_paths)} of "
            f"{len(token_set.primitive_colors)} primitive colours "
            "are never referenced:"
        )
        for path in unused_paths:
            lines.append(f"  - {path}")
        lines.append("")

    lines.append("Summary")
    lines.append("-" * 60)
    lines.append(
        f"errors: {counts['errors']}  "
        f"warnings: {counts['warnings']}  "
        f"info: {counts['info']}  "
        f"total findings: {counts['total']}"
    )
    if counts["errors"] == 0:
        lines.append("Result: PASS — no errors (warnings do not fail).")
    else:
        lines.append("Result: FAIL — errors found.")
    return "\n".join(lines) + "\n"


def render_json_report(
    repo_root: Path,
    token_set: TokenSet,
    findings: list[Finding],
    unused_paths: list[str],
) -> str:
    """Machine-readable report: counts, files, findings, unused list."""
    counts = summarise(findings)
    payload = {
        "tool": "prism-token-lint",
        "repo": str(repo_root),
        "files": [
            {
                "path": entry.rel_path,
                "kind": FILE_KINDS.get(entry.rel_path, entry.kind),
                "tokens": len(entry.tokens),
            }
            for entry in token_set.files
        ],
        "counts": counts,
        "passed": counts["errors"] == 0,
        "unused_primitives": unused_paths,
        "findings": [
            {
                "severity": finding.severity,
                "code": finding.code,
                "message": finding.message,
                "file": finding.file,
                "path": finding.path,
            }
            for finding in findings
        ],
    }
    return json.dumps(payload, indent=2) + "\n"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Lint the Prism DTCG token files (tokens/)."
    )
    parser.add_argument(
        "--repo",
        type=Path,
        default=None,
        help="Repository root (default: the parent of this script's directory).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit the report as JSON instead of human-readable text.",
    )
    parser.add_argument(
        "--quiet",
        action="store_true",
        help="Print only the summary line (or, with --json, only the JSON).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    repo_root = args.repo or Path(__file__).resolve().parent.parent
    if not (repo_root / "tokens").is_dir():
        print(f"error: no tokens/ directory under {repo_root}", file=sys.stderr)
        return 2

    try:
        token_set = load_token_set(repo_root)
    except (FileNotFoundError, ValueError, json.JSONDecodeError) as exc:
        print(f"error: cannot load token files: {exc}", file=sys.stderr)
        return 2

    findings, unused_paths = lint_token_set(token_set)
    counts = summarise(findings)

    if args.json:
        print(render_json_report(repo_root, token_set, findings, unused_paths), end="")
    elif args.quiet:
        print(
            f"errors: {counts['errors']}  warnings: {counts['warnings']}  "
            f"info: {counts['info']}  "
            f"({'PASS' if counts['errors'] == 0 else 'FAIL'})"
        )
    else:
        print(
            render_text_report(repo_root, token_set, findings, unused_paths),
            end="",
        )

    return 1 if counts["errors"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
