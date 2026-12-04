# Prism — PostgreSQL schema for design-system analytics

The SQL mirror of Prism's real analytics model: design tokens, theme
overrides, token adoption, component usage, theme coverage, and computed
contrast checks. The seed data carries the verified Phase 4 figures
(snapshot **2026-12-04**). PostgreSQL 16.

## What the schema models

| Table | Contents |
|---|---|
| `tokens` | All 109 design tokens (47 primitive colors, 35 dimensions, 27 semantic). `path` is the dotted DTCG path (`color.neutral.500`, `spacing.4`); `value` keeps the source form — literals for primitives, `{path}` references for semantic tokens. |
| `themes` | The 5 themes: light (base), dark, sunset (built in); ocean, forest (community marketplace themes). |
| `theme_overrides` | One row per token a theme changes from the light base (58 rows: dark 19, sunset 11, ocean 14, forest 14). Light has no rows — it is the base. |
| `token_adoption` | Per-snapshot boolean: is each semantic token referenced in the source tree? 2026-12-04: **23 of 27 used (85%)**. Unused: `color.success.on`, `color.warning.on`, `color.info.on`, `color.text.inverse`. |
| `component_usage` | Per-snapshot reference counts per component. 2026-12-04: **182 total uses across 10 components** (Button 51, Card 45, Badge 22, Toast 15, Input 13, Progress 9, Table 8, Select 7, Modal 6, Tabs 6). |
| `theme_coverage` | Per-snapshot override coverage per theme. 2026-12-04: light 0/27, dark 19/27, sunset 11/27, ocean 14/27, forest 14/27 (average 43%). |
| `contrast_checks` | Computed WCAG contrast ratios for semantic fg/bg pairs per theme. 34 pairs × 3 themes (light, dark, sunset) = **102 rows, 0 AA failures**. Ratios come from `data/contrast-table.json` (4dp); `passes_aa` is ratio ≥ 4.5. `fg`/`bg` use dotted token paths (`color.text.default`). |

Views:

| View | Columns |
|---|---|
| `adoption_summary` | `snapshot_date, used_count, total, percent` |
| `component_usage_total` | `snapshot_date, total_uses, components_in_use` |
| `theme_coverage_summary` | `snapshot_date, theme_id, overrides, total, percent` |
| `contrast_summary` | `theme, checks, failures` |

Integrity: foreign keys from overrides/adoption/coverage to `tokens` and
`themes`; `CHECK` constraints on `kind`, non-negative counts,
`overrides <= total`, `ratio >= 1`, and `passes_aa = (ratio >= 4.5)`.

## Files

| File | Purpose |
|---|---|
| `db/schema.sql` | DDL: 7 tables, indexes, 4 views. Idempotent (DROP IF EXISTS / CREATE OR REPLACE). |
| `db/seed.sql` | All seed rows, generated from the real token JSON files and `data/contrast-table.json`. Idempotent (ON CONFLICT DO NOTHING). |
| `db/verify.sql` | 22 labelled checks against the Phase 4 figures, plus detail listings. |
| `db/test.sh` | End-to-end test on a scratch database (see below). |
| `db/README.md` | This file. |

## How to load

```sh
# As the postgres superuser (passwordless sudo in this VM):
sudo -u postgres psql -d <database> -f db/schema.sql
sudo -u postgres psql -d <database> -f db/seed.sql
```

Both files are safe to re-run: `schema.sql` drops and recreates its
objects, and every seed INSERT uses `ON CONFLICT DO NOTHING`.

## How to verify

```sh
bash db/test.sh
```

This drops/creates a scratch database `prism_test`, loads schema + seed
**twice** (the second load must be error-free — the idempotency proof),
runs `db/verify.sql`, and fails if any check reads FAIL. It drops the
scratch database at the end. Expected result: **22 checks PASS** —
adoption 85% (23/27), component total 182, 10 components in use, coverage
dark 70 / ocean 52 / forest 52 / sunset 41 / light 0, contrast 102 checks
with 0 failures, token rows 109 (47 primitive / 35 dimension / 27 semantic).

To verify manually against any loaded database:

```sh
sudo -u postgres psql -d <database> -f db/verify.sql
```

## Table / column contract (for the Python seed generator)

The Python seed generator (Phase 5) must emit INSERTs against exactly
these tables and columns:

```sql
tokens          (path TEXT PK, kind TEXT, type TEXT, value TEXT)
                -- kind IN ('primitive', 'semantic', 'dimension')
themes          (id TEXT PK, name TEXT, is_builtin BOOLEAN)
theme_overrides (theme_id TEXT FK -> themes.id,
                 token_path TEXT FK -> tokens.path,
                 value TEXT, PK (theme_id, token_path))
token_adoption  (snapshot_date DATE, token_path TEXT FK -> tokens.path,
                 used BOOLEAN, PK (snapshot_date, token_path))
component_usage (snapshot_date DATE, component TEXT,
                 uses INTEGER >= 0, PK (snapshot_date, component))
theme_coverage  (snapshot_date DATE, theme_id TEXT FK -> themes.id,
                 overrides INTEGER >= 0, total INTEGER > 0,
                 PK (snapshot_date, theme_id), overrides <= total)
contrast_checks (theme TEXT, fg TEXT, bg TEXT, ratio NUMERIC(6,4) >= 1,
                 passes_aa BOOLEAN, PK (theme, fg, bg),
                 passes_aa = (ratio >= 4.5))
```

Rules for generated rows:

- Token `path` is the dotted DTCG path; `value` is the literal `$value`
  from the JSON source, including `{...}` references for semantic tokens
  (do not resolve them).
- `theme_overrides` rows come from `tokens/semantic/color.dark.json`
  (theme `dark`) and `tokens/themes/*.json` (`sunset`, `ocean`, `forest`).
  Light has no override rows.
- `contrast_checks` rows come from `data/contrast-table.json`: one row
  per pair per theme in `ratios`; convert the CSS-variable spelling
  (`color-text-default`) to the dotted path (`color.text.default`);
  keep ratios to 4 decimal places; `passes_aa` is ratio ≥ 4.5.
- Every generated INSERT must end with the matching `ON CONFLICT ...
  DO NOTHING` clause so re-loading stays idempotent.
- Token sources of truth: `tokens/primitives/color.json`,
  `tokens/primitives/dimension.json`, `tokens/semantic/color.json`.
