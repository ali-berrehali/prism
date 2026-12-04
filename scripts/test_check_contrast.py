"""Tests for check_contrast.py — the WCAG contrast cross-check.

Covers the luminance/ratio formula against known values, agreement
between the recomputation and the canonical contrast table on the real
fixtures (102/102 within 0.01, 102/102 AA), and the failure paths:
a tampered table ratio, a missing token, and the CLI exit codes.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from check_contrast import (
    contrast_ratio,
    cross_check,
    luminance,
    main,
    summarise,
)
from prism_analytics import load_contrast_table, load_resolved_colors

REPO_ROOT = Path(__file__).resolve().parent.parent


# ---------------------------------------------------------------------------
# WCAG formula against known values
# ---------------------------------------------------------------------------


def test_luminance_of_black_and_white():
    assert luminance("#000000") == pytest.approx(0.0)
    assert luminance("#ffffff") == pytest.approx(1.0)


def test_luminance_of_mid_grey():
    # sRGB #808080 linearises to about 0.2159.
    assert luminance("#808080") == pytest.approx(0.21586, abs=1e-4)


def test_contrast_ratio_black_on_white_is_21():
    assert contrast_ratio("#000000", "#ffffff") == pytest.approx(21.0)


def test_contrast_ratio_is_symmetric():
    assert contrast_ratio("#112233", "#aabbcc") == pytest.approx(
        contrast_ratio("#aabbcc", "#112233")
    )


def test_contrast_ratio_of_identical_colours_is_1():
    assert contrast_ratio("#7c3aed", "#7c3aed") == pytest.approx(1.0)


def test_three_digit_hex_is_expanded():
    assert luminance("#fff") == pytest.approx(1.0)
    assert luminance("#000") == pytest.approx(0.0)


def test_invalid_hex_raises():
    with pytest.raises(ValueError):
        luminance("#12")


# ---------------------------------------------------------------------------
# Real fixtures
# ---------------------------------------------------------------------------


def test_real_fixtures_agree_within_tolerance_and_pass_aa():
    resolved = load_resolved_colors(REPO_ROOT)
    table = load_contrast_table(REPO_ROOT)
    results, problems = cross_check(resolved, table)
    assert len(results) == 102
    assert problems == []
    summary = summarise(results)
    assert summary["aa_passing"] == 102
    assert summary["agreeing"] == 102
    assert summary["worst_deviation"] <= 0.01
    assert summary["lowest_ratio"] >= 4.5


def test_worst_deviation_is_tiny_on_the_real_table():
    resolved = load_resolved_colors(REPO_ROOT)
    table = load_contrast_table(REPO_ROOT)
    results, _ = cross_check(resolved, table)
    assert summarise(results)["worst_deviation"] <= 0.0001


def test_lowest_ratio_pair_is_the_known_warning_text_pair():
    resolved = load_resolved_colors(REPO_ROOT)
    table = load_contrast_table(REPO_ROOT)
    results, _ = cross_check(resolved, table)
    lowest = min(results, key=lambda r: r.computed_ratio)
    assert lowest.fg == "color-warning-text"
    assert lowest.bg == "color-warning-muted"
    assert lowest.theme == "light"


# ---------------------------------------------------------------------------
# Failure paths
# ---------------------------------------------------------------------------


def test_tampered_table_ratio_is_reported():
    resolved = load_resolved_colors(REPO_ROOT)
    table = copy.deepcopy(load_contrast_table(REPO_ROOT))
    table["pairs"][0]["ratios"]["light"] += 0.5
    results, problems = cross_check(resolved, table)
    assert len(results) == 102
    assert len(problems) == 1
    assert "color-text-default" in problems[0]
    assert "light" in problems[0]


def test_tampered_ratio_within_tolerance_is_not_a_problem():
    resolved = load_resolved_colors(REPO_ROOT)
    table = copy.deepcopy(load_contrast_table(REPO_ROOT))
    table["pairs"][0]["ratios"]["light"] += 0.005
    _, problems = cross_check(resolved, table)
    assert problems == []


def test_missing_token_in_a_pair_is_reported():
    resolved = load_resolved_colors(REPO_ROOT)
    table = copy.deepcopy(load_contrast_table(REPO_ROOT))
    table["pairs"][0]["fg"] = "color-no-such-token"
    _, problems = cross_check(resolved, table)
    assert problems
    assert "color-no-such-token" in problems[0]


def test_missing_theme_is_reported():
    resolved = load_resolved_colors(REPO_ROOT)
    del resolved["dark"]
    table = load_contrast_table(REPO_ROOT)
    _, problems = cross_check(resolved, table)
    assert any('Theme "dark" missing' in p for p in problems)


def test_higher_threshold_can_fail_aa():
    resolved = load_resolved_colors(REPO_ROOT)
    table = load_contrast_table(REPO_ROOT)
    _, problems = cross_check(resolved, table, threshold=18.0)
    assert problems
    assert any("below the AA threshold" in p for p in problems)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def test_main_exits_zero_on_the_real_fixtures(capsys):
    assert main(["--repo", str(REPO_ROOT)]) == 0
    out = capsys.readouterr().out
    assert "102/102" in out
    assert "PASS" in out


def test_main_json_exits_zero_and_reports_summary(capsys):
    assert main(["--repo", str(REPO_ROOT), "--json"]) == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["passed"] is True
    assert payload["summary"]["aa_passing"] == 102
    assert payload["summary"]["total"] == 102


def test_main_exits_two_when_fixtures_are_missing(tmp_path):
    assert main(["--repo", str(tmp_path)]) == 2
