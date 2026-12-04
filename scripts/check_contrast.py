#!/usr/bin/env python3
"""Prism contrast cross-check — recompute WCAG ratios from the resolved
colours and compare them with the canonical contrast table.

Usage:
    python3 scripts/check_contrast.py [--repo PATH] [--json]
        [--tolerance 0.01] [--threshold 4.5]

    python3 scripts/check_contrast.py --json > contrast-report.json

The canonical fixtures (already generated, never regenerated here):

- ``data/resolved-colors.json`` — 74 tokens x 3 themes (light, dark,
  sunset), each token resolved to a hex value. Keys are the CSS
  variable names without the leading ``--`` (``color-text-default``).
- ``data/contrast-table.json`` — 34 text-on-fill pairs x 3 themes,
  ratios to 4 decimal places, AA threshold 4.5.

This script recomputes every ratio from the resolved colours with the
WCAG 2.2 relative-luminance formula — the same formula as
``luminance`` / ``contrastRatio`` in src/lib/contrast.ts — and asserts
agreement with the table within the tolerance (default 0.01, the
rounding slack of the 4-decimal-place table). It reports:

- the worst absolute deviation across all 102 checks,
- the AA pass count (expected 102/102: every pair passes 4.5:1 in
  every theme),
- the lowest ratio and which pair/theme it belongs to,
- every pair/theme whose recomputed ratio disagrees with the table
  beyond tolerance, or that fails AA.

Exit status is 0 when every ratio agrees within tolerance and every
check passes AA, 1 when any check disagrees or fails, and 2 for usage
or input problems (missing fixture, unknown token in a pair).

Examples:
    python3 scripts/check_contrast.py
    python3 scripts/check_contrast.py --tolerance 0.005
    python3 scripts/check_contrast.py --json
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from prism_analytics import (  # noqa: E402
    AA_RATIO,
    CONTRAST_THEMES,
    load_contrast_table,
    load_resolved_colors,
)

#: Default agreement tolerance: the table stores ratios to 4 decimal
#: places, so a recomputation should never be further away than this.
DEFAULT_TOLERANCE = 0.01


# ---------------------------------------------------------------------------
# WCAG 2.2 relative luminance (mirrors src/lib/contrast.ts)
# ---------------------------------------------------------------------------


def _channel(hex_pair: str) -> float:
    """Linearise one sRGB channel given as two hex digits."""
    value = int(hex_pair, 16) / 255
    return value / 12.92 if value <= 0.03928 else ((value + 0.055) / 1.055) ** 2.4


def luminance(hex_color: str) -> float:
    """WCAG 2.2 relative luminance of a #rrggbb colour.

    Three-digit (#rgb) and eight-digit (#rrggbbaa) forms are accepted
    too: the first is expanded, the second has its alpha channel
    ignored, matching how the token values are used in the app.
    """
    text = hex_color.lstrip("#")
    if len(text) == 3:
        text = "".join(char * 2 for char in text)
    if len(text) == 8:
        text = text[:6]
    if len(text) != 6:
        raise ValueError(f"Not a hex colour: {hex_color!r}")
    return (
        0.2126 * _channel(text[0:2])
        + 0.7152 * _channel(text[2:4])
        + 0.0722 * _channel(text[4:6])
    )


def contrast_ratio(foreground: str, background: str) -> float:
    """WCAG contrast ratio between two hex colours."""
    lighter = max(luminance(foreground), luminance(background))
    darker = min(luminance(foreground), luminance(background))
    return (lighter + 0.05) / (darker + 0.05)


# ---------------------------------------------------------------------------
# Cross-check
# ---------------------------------------------------------------------------


@dataclass
class CheckResult:
    """One pair/theme comparison: table ratio vs recomputed ratio."""

    fg: str
    bg: str
    intent: str
    theme: str
    table_ratio: float
    computed_ratio: float
    passes_aa: bool

    @property
    def deviation(self) -> float:
        return abs(self.computed_ratio - self.table_ratio)

    #: True when the recomputed ratio agrees with the table within the
    #: requested tolerance (set by cross_check).
    agrees: bool = True


def cross_check(
    resolved: dict[str, dict[str, str]],
    table: dict,
    tolerance: float = DEFAULT_TOLERANCE,
    threshold: float = AA_RATIO,
) -> tuple[list[CheckResult], list[str]]:
    """Compare every table ratio against a recomputation.

    Returns ``(results, problems)``: one CheckResult per pair per
    theme (34 x 3 = 102), plus a list of problem strings for missing
    tokens, disagreements beyond tolerance, and AA failures.
    """
    results: list[CheckResult] = []
    problems: list[str] = []

    for pair in table["pairs"]:
        fg = pair["fg"]
        bg = pair["bg"]
        intent = pair.get("intent", "")
        for theme in CONTRAST_THEMES:
            theme_colors = resolved.get(theme)
            if theme_colors is None:
                problems.append(f'Theme "{theme}" missing from resolved-colors.json.')
                continue
            if fg not in theme_colors:
                problems.append(
                    f'Pair "{fg}" on "{bg}": foreground token "{fg}" '
                    f'missing from resolved colours for theme "{theme}".'
                )
                continue
            if bg not in theme_colors:
                problems.append(
                    f'Pair "{fg}" on "{bg}": background token "{bg}" '
                    f'missing from resolved colours for theme "{theme}".'
                )
                continue
            table_ratio = float(pair["ratios"][theme])
            computed = contrast_ratio(theme_colors[fg], theme_colors[bg])
            result = CheckResult(
                fg=fg,
                bg=bg,
                intent=intent,
                theme=theme,
                table_ratio=table_ratio,
                computed_ratio=computed,
                passes_aa=computed >= threshold,
                agrees=abs(computed - table_ratio) <= tolerance,
            )
            results.append(result)
            if not result.agrees:
                problems.append(
                    f'Pair "{fg}" on "{bg}" ({theme}): table says '
                    f"{table_ratio:.4f}, recomputed {computed:.4f} "
                    f"(deviation {result.deviation:.4f} > {tolerance})."
                )
            if not result.passes_aa:
                problems.append(
                    f'Pair "{fg}" on "{bg}" ({theme}): ratio '
                    f"{computed:.4f} is below the AA threshold {threshold}."
                )

    return results, problems


def summarise(results: list[CheckResult]) -> dict:
    """Aggregate figures for the report."""
    total = len(results)
    passing = sum(1 for r in results if r.passes_aa)
    agreeing = sum(1 for r in results if r.agrees)
    worst = max(results, key=lambda r: r.deviation) if results else None
    lowest = min(results, key=lambda r: r.computed_ratio) if results else None
    return {
        "total": total,
        "aa_passing": passing,
        "agreeing": agreeing,
        "worst_deviation": worst.deviation if worst else 0.0,
        "worst_pair": (
            {"fg": worst.fg, "bg": worst.bg, "theme": worst.theme} if worst else None
        ),
        "lowest_ratio": lowest.computed_ratio if lowest else 0.0,
        "lowest_pair": (
            {"fg": lowest.fg, "bg": lowest.bg, "theme": lowest.theme}
            if lowest
            else None
        ),
    }


def render_text_report(
    results: list[CheckResult], problems: list[str], tolerance: float, threshold: float
) -> str:
    """Human-readable report."""
    summary = summarise(results)
    lines: list[str] = []
    lines.append("Prism contrast cross-check")
    lines.append("=" * 60)
    lines.append(f"Pairs checked: {len(results) // len(CONTRAST_THEMES)}")
    lines.append(f"Themes: {', '.join(CONTRAST_THEMES)}")
    lines.append(f"Total checks: {summary['total']}")
    lines.append(
        f"AA pass count: {summary['aa_passing']}/{summary['total']} "
        f"(threshold {threshold}:1)"
    )
    lines.append(
        f"Agreement within {tolerance}: "
        f"{summary['agreeing']}/{summary['total']}"
    )
    worst = summary["worst_pair"]
    lines.append(
        f"Worst deviation: {summary['worst_deviation']:.4f} "
        f"({worst['fg']} on {worst['bg']}, {worst['theme']})"
        if worst
        else "Worst deviation: n/a"
    )
    lowest = summary["lowest_pair"]
    lines.append(
        f"Lowest ratio: {summary['lowest_ratio']:.4f} "
        f"({lowest['fg']} on {lowest['bg']}, {lowest['theme']})"
        if lowest
        else "Lowest ratio: n/a"
    )
    lines.append("")
    if problems:
        lines.append(f"PROBLEMS ({len(problems)}):")
        for problem in problems:
            lines.append(f"  - {problem}")
        lines.append("")
        lines.append("Result: FAIL.")
    else:
        lines.append("Result: PASS — all ratios agree and all checks pass AA.")
    return "\n".join(lines) + "\n"


def render_json_report(
    results: list[CheckResult], problems: list[str], tolerance: float, threshold: float
) -> str:
    """Machine-readable report."""
    summary = summarise(results)
    payload = {
        "tool": "prism-contrast-check",
        "tolerance": tolerance,
        "aa_threshold": threshold,
        "summary": summary,
        "passed": not problems,
        "problems": problems,
        "checks": [
            {
                "fg": r.fg,
                "bg": r.bg,
                "intent": r.intent,
                "theme": r.theme,
                "table_ratio": round(r.table_ratio, 4),
                "computed_ratio": round(r.computed_ratio, 4),
                "deviation": round(r.deviation, 4),
                "agrees": r.agrees,
                "passes_aa": r.passes_aa,
            }
            for r in results
        ],
    }
    return json.dumps(payload, indent=2) + "\n"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Cross-check data/contrast-table.json against "
        "data/resolved-colors.json by recomputing WCAG ratios."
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
        "--tolerance",
        type=float,
        default=DEFAULT_TOLERANCE,
        help=f"Maximum allowed |computed - table| ratio (default {DEFAULT_TOLERANCE}).",
    )
    parser.add_argument(
        "--threshold",
        type=float,
        default=AA_RATIO,
        help=f"AA ratio threshold (default {AA_RATIO}).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    repo_root = args.repo or Path(__file__).resolve().parent.parent
    try:
        resolved = load_resolved_colors(repo_root)
        table = load_contrast_table(repo_root)
    except (FileNotFoundError, ValueError, json.JSONDecodeError) as exc:
        print(f"error: cannot load contrast fixtures: {exc}", file=sys.stderr)
        return 2

    results, problems = cross_check(
        resolved, table, tolerance=args.tolerance, threshold=args.threshold
    )

    if args.json:
        print(
            render_json_report(results, problems, args.tolerance, args.threshold),
            end="",
        )
    else:
        print(
            render_text_report(results, problems, args.tolerance, args.threshold),
            end="",
        )

    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
