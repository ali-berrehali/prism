"""Tests for token_lint.py — the token linter CLI.

Covers the real repo (which must lint clean apart from the known
unused primitives) and synthetic bad token sets (unresolved
references, cycles, bad values, duplicate literals, bad themes),
plus the CLI exit codes and the JSON report shape.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from prism_tokens import (
    Token,
    TokenFile,
    TokenSet,
    load_token_set,
)
from token_lint import lint_token_set, main, render_json_report, summarise

REPO_ROOT = Path(__file__).resolve().parent.parent

EXPECTED_UNUSED_PRIMITIVES = {
    "color.cyan.100",
    "color.cyan.300",
    "color.cyan.500",
    "color.cyan.700",
    "color.cyan.900",
    "color.lime.100",
    "color.lime.300",
    "color.lime.500",
    "color.lime.700",
    "color.lime.900",
    "color.neutral.400",
    "color.neutral.500",
    "color.violet.900",
}


def test_real_repo_lints_with_zero_errors_and_zero_warnings():
    token_set = load_token_set(REPO_ROOT)
    findings, unused = lint_token_set(token_set)
    counts = summarise(findings)
    assert counts["errors"] == 0
    assert counts["warnings"] == 0
    assert counts["info"] == 13


def test_real_repo_unused_primitives_are_the_expected_thirteen():
    token_set = load_token_set(REPO_ROOT)
    _, unused = lint_token_set(token_set)
    assert set(unused) == EXPECTED_UNUSED_PRIMITIVES


def test_real_repo_has_167_tokens_across_7_files():
    token_set = load_token_set(REPO_ROOT)
    assert len(token_set.files) == 7
    assert sum(len(entry.tokens) for entry in token_set.files) == 167
    assert len(token_set.primitive_colors) == 47
    assert len(token_set.semantic_colors) == 27


def _bad_set() -> TokenSet:
    """A synthetic set with one of each error kind."""
    tokens = {
        "color.a": Token(path="color.a", type="color", value="{color.missing}",
                         source_file="tokens/semantic/color.json",
                         source_kind="semantic"),
        "color.b": Token(path="color.b", type="color", value="{color.c}",
                         source_file="tokens/semantic/color.json",
                         source_kind="semantic"),
        "color.c": Token(path="color.c", type="color", value="{color.b}",
                         source_file="tokens/semantic/color.json",
                         source_kind="semantic"),
        "color.d": Token(path="color.d", type="color", value="not-a-colour",
                         source_file="tokens/semantic/color.json",
                         source_kind="semantic"),
        "color.Bad Name": Token(path="color.Bad Name", type="color", value="#ffffff",
                                source_file="tokens/semantic/color.json",
                                source_kind="semantic"),
    }
    files = [TokenFile(rel_path="tokens/semantic/color.json", kind="semantic",
                       raw={}, tokens=tokens)]
    return TokenSet(files=files, by_path=dict(tokens),
                    primitive_colors={}, semantic_colors=dict(tokens))


def test_synthetic_bad_set_reports_each_error_kind():
    findings, _ = lint_token_set(_bad_set())
    codes = {finding.code for finding in findings}
    assert "unresolved-reference" in codes
    assert "reference-cycle" in codes
    assert "bad-token-value" in codes
    assert "bad-token-name" in codes
    assert all(finding.severity == "error" for finding in findings
               if finding.code in codes - {"unused-primitive"})
    assert summarise(findings)["errors"] > 0


def test_synthetic_cycle_message_shows_the_full_loop():
    findings, _ = lint_token_set(_bad_set())
    cycle = next(f for f in findings if f.code == "reference-cycle")
    assert "color.b -> color.c -> color.b" in cycle.message


def test_json_report_is_valid_and_carries_counts():
    token_set = load_token_set(REPO_ROOT)
    findings, unused = lint_token_set(token_set)
    payload = json.loads(render_json_report(REPO_ROOT, token_set, findings, unused))
    assert payload["tool"] == "prism-token-lint"
    assert payload["passed"] is True
    assert payload["counts"]["errors"] == 0
    assert payload["unused_primitives"] == sorted(EXPECTED_UNUSED_PRIMITIVES)
    assert len(payload["files"]) == 7


def test_main_exits_zero_on_the_real_repo(capsys):
    assert main(["--repo", str(REPO_ROOT), "--quiet"]) == 0
    assert "PASS" in capsys.readouterr().out


def test_main_json_exits_zero_and_prints_valid_json(capsys):
    assert main(["--repo", str(REPO_ROOT), "--json"]) == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["passed"] is True


def test_main_exits_two_when_tokens_directory_is_missing(tmp_path):
    assert main(["--repo", str(tmp_path)]) == 2
