"""Tests for seed.py — the analytics seed generator.

Covers the derivation against the documented figures (Phase 4 as
amended in Phase 5: the token-search feature added one <Input> and
one <Badge> to src/, moving live component usage 182 -> 184 — the
derivation must reproduce them from the real repo state, not from
literals), the verification function (passing on the real snapshot,
failing on a tampered one), the SQL emission (tables, columns, row
counts, quote escaping, db/schema.sql compatibility), and the CLI
writing both outputs.
"""

from __future__ import annotations

import json
from pathlib import Path

from seed import (
    EXPECTED_COMPONENT_USAGE,
    TABLE_COLUMNS,
    derive_snapshot,
    insert_statement,
    main,
    render_seed_sql,
    sql_literal,
    verify_against_phase4,
)

REPO_ROOT = Path(__file__).resolve().parent.parent


# ---------------------------------------------------------------------------
# Derivation vs the documented Phase 4 figures
# ---------------------------------------------------------------------------


def test_derived_adoption_is_23_of_27_with_the_known_unused_four():
    snapshot = derive_snapshot(REPO_ROOT)
    adoption = snapshot["summary"]["token_adoption"]
    assert adoption["used"] == 23
    assert adoption["total"] == 27
    assert adoption["percent"] == 85
    assert sorted(adoption["unused"]) == [
        "color.info.on",
        "color.success.on",
        "color.text.inverse",
        "color.warning.on",
    ]


def test_derived_component_usage_matches_phase4_counts():
    snapshot = derive_snapshot(REPO_ROOT)
    usage = {row["component"]: row["usage_count"] for row in snapshot["component_usage"]}
    assert usage == EXPECTED_COMPONENT_USAGE
    assert snapshot["summary"]["component_usage_total"] == 184


def test_derived_theme_coverage_matches_phase4():
    snapshot = derive_snapshot(REPO_ROOT)
    coverage = {row["theme_id"]: row for row in snapshot["theme_coverage"]}
    assert coverage["light"]["overrides"] == 0
    assert coverage["dark"]["overrides"] == 19
    assert coverage["sunset"]["overrides"] == 11
    assert coverage["ocean"]["overrides"] == 14
    assert coverage["forest"]["overrides"] == 14
    assert coverage["dark"]["percent"] == 70
    assert coverage["sunset"]["percent"] == 41
    assert coverage["ocean"]["percent"] == 52
    assert coverage["forest"]["percent"] == 52
    assert [row["theme_id"] for row in snapshot["theme_coverage"]] == [
        "light", "dark", "sunset", "ocean", "forest",
    ]


def test_derived_contrast_checks_are_102_all_passing():
    snapshot = derive_snapshot(REPO_ROOT)
    contrast = snapshot["summary"]["contrast_checks"]
    assert contrast["total"] == 102
    assert contrast["passing_aa"] == 102
    assert len(snapshot["contrast_checks"]) == 102
    assert all(row["passes_aa"] for row in snapshot["contrast_checks"])
    assert {row["theme"] for row in snapshot["contrast_checks"]} == {
        "light", "dark", "sunset",
    }


def test_derived_snapshot_carries_all_167_token_rows():
    snapshot = derive_snapshot(REPO_ROOT)
    assert len(snapshot["tokens"]) == 167
    paths = {row["path"] for row in snapshot["tokens"]}
    assert "color.surface.default" in paths
    assert "color.neutral.900" in paths
    assert "spacing.4" in paths


def test_phase4_verification_passes_on_the_real_snapshot():
    snapshot = derive_snapshot(REPO_ROOT)
    assert verify_against_phase4(snapshot) == []


def test_phase4_verification_fails_on_a_tampered_snapshot():
    snapshot = derive_snapshot(REPO_ROOT)
    snapshot["component_usage"][0]["usage_count"] = 999
    problems = verify_against_phase4(snapshot)
    assert problems
    assert any("Button" in p for p in problems)


def test_phase4_verification_fails_on_wrong_unused_tokens():
    snapshot = derive_snapshot(REPO_ROOT)
    snapshot["summary"]["token_adoption"]["unused"] = ["color.surface.default"]
    problems = verify_against_phase4(snapshot)
    assert any("Unused tokens" in p for p in problems)


# ---------------------------------------------------------------------------
# SQL emission
# ---------------------------------------------------------------------------


def test_sql_literal_escapes_quotes_and_handles_types():
    assert sql_literal("it's") == "'it''s'"
    assert sql_literal(True) == "TRUE"
    assert sql_literal(False) == "FALSE"
    assert sql_literal(42) == "42"
    assert sql_literal(4.5) == "4.5"
    assert sql_literal(None) == "NULL"


def test_insert_statement_uses_the_documented_columns():
    statement = insert_statement(
        "component_usage",
        {"snapshot_date": "2026-12-04", "component": "Button", "uses": 51},
    )
    assert statement == (
        "INSERT INTO component_usage (snapshot_date, component, uses) "
        "VALUES ('2026-12-04', 'Button', 51) ON CONFLICT DO NOTHING;"
    )


def test_sql_tables_match_the_brief_names():
    assert set(TABLE_COLUMNS) == {
        "tokens", "themes", "token_adoption", "component_usage",
        "theme_coverage", "contrast_checks",
    }


def test_rendered_sql_has_all_sections_with_the_right_row_counts():
    snapshot = derive_snapshot(REPO_ROOT)
    sql = render_seed_sql(snapshot)
    # The SQL tokens section holds only the 109 defining rows; the
    # JSON snapshot keeps all 167 (including overrides).
    assert "-- tokens: 109 rows" in sql
    assert "-- themes: 5 rows" in sql
    assert "-- token_adoption: 27 rows" in sql
    assert "-- component_usage: 10 rows" in sql
    assert "-- theme_coverage: 5 rows" in sql
    assert "-- contrast_checks: 102 rows" in sql
    assert sql.count("INSERT INTO tokens ") == 109
    assert sql.count("INSERT INTO themes ") == 5
    assert sql.count("INSERT INTO contrast_checks ") == 102
    assert (
        "INSERT INTO themes (id, name, is_builtin) "
        "VALUES ('ocean', 'Ocean', FALSE) ON CONFLICT DO NOTHING;" in sql
    )
    date = snapshot["generated_at"][:10]
    assert (
        f"INSERT INTO component_usage (snapshot_date, component, uses) "
        f"VALUES ('{date}', 'Button', 51) ON CONFLICT DO NOTHING;" in sql
    )
    assert (
        f"INSERT INTO theme_coverage (snapshot_date, theme_id, overrides, total) "
        f"VALUES ('{date}', 'dark', 19, 27) ON CONFLICT DO NOTHING;" in sql
    )


def test_rendered_sql_keeps_the_font_family_value_intact():
    snapshot = derive_snapshot(REPO_ROOT)
    sql = render_seed_sql(snapshot)
    # The brand font stack contains double quotes; they must survive
    # intact inside the single-quoted SQL literal.
    assert "'\"Press Start 2P\", ui-monospace, monospace'" in sql


def test_rendered_sql_header_states_the_schema_match():
    snapshot = derive_snapshot(REPO_ROOT)
    sql = render_seed_sql(snapshot)
    assert "match db/schema.sql exactly" in sql
    assert "ON CONFLICT DO NOTHING" in sql
    assert "tokens, themes, token_adoption" in sql


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def test_main_writes_json_and_sql_and_verifies(tmp_path):
    json_out = tmp_path / "seed.json"
    sql_out = tmp_path / "seed.sql"
    assert main([
        "--repo", str(REPO_ROOT),
        "--out-json", str(json_out),
        "--out-sql", str(sql_out),
        "--verify",
    ]) == 0
    payload = json.loads(json_out.read_text(encoding="utf-8"))
    assert payload["summary"]["token_adoption"]["used"] == 23
    assert payload["summary"]["component_usage_total"] == 184
    sql = sql_out.read_text(encoding="utf-8")
    assert "INSERT INTO tokens " in sql
    assert "INSERT INTO contrast_checks " in sql


def test_main_quiet_reports_pass(capsys, tmp_path):
    assert main([
        "--repo", str(REPO_ROOT),
        "--out-json", str(tmp_path / "s.json"),
        "--out-sql", str(tmp_path / "s.sql"),
        "--verify", "--quiet",
    ]) == 0
    assert "PASS" in capsys.readouterr().out


def test_main_exits_two_when_repo_has_no_tokens(tmp_path):
    assert main(["--repo", str(tmp_path)]) == 2
