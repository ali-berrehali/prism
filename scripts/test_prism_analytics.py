"""Tests for prism_analytics.py — the Python mirror of src/lib/analytics.ts.

Covers the utility-stem derivation, the token-usage matcher (including
the longer-stem rejection and the @theme exclusion), source-tree
loading, component counting (including the Toast special case), theme
coverage maths, and the contrast fixture loaders.
"""

from __future__ import annotations

from pathlib import Path

from prism_analytics import (
    compute_component_usage,
    compute_theme_coverage,
    compute_token_adoption,
    contrast_check_rows,
    count_component_usage,
    is_token_used,
    load_contrast_table,
    load_resolved_colors,
    load_source_files,
    strip_theme_blocks,
    token_css_variable,
    token_utility_stem,
)

REPO_ROOT = Path(__file__).resolve().parent.parent


# ---------------------------------------------------------------------------
# Stems and variables
# ---------------------------------------------------------------------------


def test_utility_stem_drops_trailing_default_and_aliases_roots():
    assert token_utility_stem("color.surface.default") == "surface"
    assert token_utility_stem("color.text.muted") == "ink-muted"
    assert token_utility_stem("color.border.strong") == "line-strong"
    assert token_utility_stem("color.interactive.on") == "brand-on"
    assert token_utility_stem("color.success.text") == "success-text"
    assert token_utility_stem("color.danger.default") == "danger"


def test_css_variable_name():
    assert token_css_variable("color.surface.default") == "--color-surface-default"
    assert token_css_variable("color.text.inverse") == "--color-text-inverse"


def test_empty_stem_for_bare_color_root():
    assert token_utility_stem("color") == ""


# ---------------------------------------------------------------------------
# Token usage matching
# ---------------------------------------------------------------------------


def test_css_variable_reference_counts_as_used():
    source = ".card { background: var(--color-surface-raised); }"
    assert is_token_used("color.surface.raised", source)


def test_tailwind_utility_counts_as_used():
    assert is_token_used("color.surface.default", '<div className="bg-surface">')
    assert is_token_used("color.text.muted", '<p className="text-ink-muted">')
    assert is_token_used("color.interactive.default", '<button className="hover:bg-brand">')


def test_longer_stem_does_not_count_as_used():
    # bg-surface must not match bg-surface-muted.
    source = '<div className="bg-surface-muted">'
    assert not is_token_used("color.surface.default", source)
    assert is_token_used("color.surface.muted", source)


def test_unrelated_source_does_not_count_as_used():
    source = '<div className="bg-red-500 text-white">'
    assert not is_token_used("color.surface.default", source)


def test_other_utility_prefixes_count():
    assert is_token_used("color.border.default", '<div className="border-line">')
    assert is_token_used("color.text.default", '<span className="ring-ink">')


# ---------------------------------------------------------------------------
# @theme stripping
# ---------------------------------------------------------------------------


def test_strip_theme_blocks_removes_the_mapping_block_only():
    css = (
        "@theme {\n  --color-surface: var(--color-surface-default);\n}\n"
        ".real { color: var(--color-text-default); }\n"
    )
    stripped = strip_theme_blocks(css)
    assert "@theme" not in stripped
    assert "--color-surface" not in stripped
    assert "--color-text-default" in stripped


def test_strip_theme_blocks_handles_nested_braces():
    css = "@theme { --a: { nested: 1; }; }\n.keep { color: red; }"
    stripped = strip_theme_blocks(css)
    assert ".keep" in stripped
    assert "--a" not in stripped


def test_strip_theme_blocks_leaves_css_without_theme_untouched():
    css = ".a { color: red; }\n.b { color: blue; }"
    assert strip_theme_blocks(css) == css


# ---------------------------------------------------------------------------
# Source-tree loading
# ---------------------------------------------------------------------------


def test_load_source_files_skips_stories_tests_and_generated_css():
    files = load_source_files(REPO_ROOT / "src", REPO_ROOT)
    assert files, "expected at least one source file"
    assert not any(name.endswith(".stories.tsx") for name in files)
    assert not any("__tests__" in name for name in files)
    assert not any(name.endswith(".test.ts") or name.endswith(".test.tsx") for name in files)
    assert not any(name.endswith("tokens.css") for name in files)
    assert any(name.endswith("globals.css") for name in files)
    assert any(name.endswith("Button.tsx") for name in files)


def test_load_source_files_strips_theme_block_from_globals_css():
    files = load_source_files(REPO_ROOT / "src", REPO_ROOT)
    globals_css = files["src/app/globals.css"]
    assert "@theme" not in globals_css


# ---------------------------------------------------------------------------
# Component usage
# ---------------------------------------------------------------------------


def test_count_jsx_usage():
    source = "<Button>one</Button>\n<Button disabled />\n<Button/>"
    assert count_component_usage("Button", source) == 3
    assert count_component_usage("Card", source) == 0


def test_count_does_not_match_longer_component_names():
    source = "<ButtonGroup><Button /></ButtonGroup>"
    assert count_component_usage("Button", source) == 1


def test_toast_counts_provider_and_hook():
    source = "<ToastProvider><App /></ToastProvider>\nconst { toast } = useToast();\nuseToast();"
    assert count_component_usage("Toast", source) == 3


def test_component_usage_covers_all_ten_components():
    files = load_source_files(REPO_ROOT / "src", REPO_ROOT)
    rows = compute_component_usage(files)
    assert [row.name for row in rows] == [
        "Button", "Badge", "Card", "Input", "Select",
        "Table", "Modal", "Toast", "Tabs", "Progress",
    ]
    assert all(row.count > 0 for row in rows)


# ---------------------------------------------------------------------------
# Adoption and coverage maths
# ---------------------------------------------------------------------------


def test_token_adoption_percent_rounds():
    rows, used, total, percent = compute_token_adoption(
        ["color.a", "color.b", "color.c"],
        {"f.tsx": '<div className="bg-a">'},
    )
    assert (used, total) == (1, 3)
    assert percent == 33


def test_token_adoption_empty_is_zero_percent():
    _, used, total, percent = compute_token_adoption([], {})
    assert (used, total, percent) == (0, 0, 0)


def test_theme_coverage_percent_rounds():
    rows = compute_theme_coverage(27, [("dark", "Dark", 19), ("light", "Light", 0)])
    assert rows[0].percent == 70
    assert rows[1].percent == 0
    assert rows[0].overrides == 19 and rows[0].total == 27


# ---------------------------------------------------------------------------
# Contrast fixtures
# ---------------------------------------------------------------------------


def test_resolved_colors_have_74_tokens_in_3_themes():
    resolved = load_resolved_colors(REPO_ROOT)
    assert set(resolved) == {"light", "dark", "sunset"}
    for theme, tokens in resolved.items():
        assert len(tokens) == 74, f"{theme} has {len(tokens)} tokens"
        assert tokens["color-text-default"].startswith("#")


def test_contrast_table_has_34_pairs_and_aa_threshold():
    table = load_contrast_table(REPO_ROOT)
    assert len(table["pairs"]) == 34
    assert float(table["aaThreshold"]) == 4.5


def test_contrast_check_rows_expand_to_102_all_passing():
    table = load_contrast_table(REPO_ROOT)
    rows = contrast_check_rows(table)
    assert len(rows) == 102
    assert all(row.passes_aa for row in rows)
    assert {row.theme for row in rows} == {"light", "dark", "sunset"}
