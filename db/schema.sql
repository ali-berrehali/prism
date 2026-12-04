-- Prism — PostgreSQL schema for design-system analytics.
--
-- Mirrors the real analytics model of Prism (see src/lib/analytics.ts and
-- src/lib/analytics-data.ts): design tokens, theme overrides, token
-- adoption snapshots, component usage snapshots, theme coverage snapshots,
-- and computed contrast checks. The seed data in db/seed.sql carries the
-- verified Phase 4 figures (snapshot 2026-12-04).
--
-- PostgreSQL 16. Idempotent: safe to re-run. Tables are dropped and
-- recreated (DROP TABLE IF EXISTS ... CASCADE), views are replaced
-- (CREATE OR REPLACE VIEW). Seed rows themselves use ON CONFLICT DO
-- NOTHING, so loading db/seed.sql twice is also safe.
--
-- Load order: db/schema.sql, then db/seed.sql. Verify with db/verify.sql
-- or run db/test.sh, which does the whole cycle on a scratch database.

BEGIN;

-- ------------------------------------------------------------------ tokens
-- Every design token in the system. path is the dotted DTCG path
-- (color.neutral.500, spacing.4, font.size.base). kind separates the
-- three tiers: 'primitive' (raw color values), 'dimension' (spacing,
-- radius, typography primitives), 'semantic' (intent-based aliases over
-- primitives). type is the DTCG $type (color, dimension, fontFamily,
-- fontWeight, number). value keeps the source form: primitive values are
-- literals (#fef3c7, 4px); semantic values are {path} references
-- ({color.neutral.200}) exactly as written in the token JSON files.
DROP TABLE IF EXISTS tokens CASCADE;
CREATE TABLE tokens (
    path  TEXT PRIMARY KEY,
    kind  TEXT NOT NULL
          CHECK (kind IN ('primitive', 'semantic', 'dimension')),
    type  TEXT NOT NULL,
    value TEXT NOT NULL
);
CREATE INDEX tokens_kind_idx ON tokens (kind);
CREATE INDEX tokens_type_idx ON tokens (type);

-- ------------------------------------------------------------------ themes
-- The five themes Prism ships: light (base, no overrides), dark and
-- sunset (built in), ocean and forest (community marketplace themes
-- bundled with the release). is_builtin is false for marketplace themes.
DROP TABLE IF EXISTS themes CASCADE;
CREATE TABLE themes (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    is_builtin BOOLEAN NOT NULL DEFAULT true
);

-- --------------------------------------------------------- theme_overrides
-- One row per token a theme changes from the light base. Light has no
-- rows: it IS the base. Counts in the Phase 4 snapshot: dark 19,
-- sunset 11, ocean 14, forest 14 (58 rows total, out of 27 semantic
-- tokens). value keeps the source form ({color.rose.500} or a literal).
DROP TABLE IF EXISTS theme_overrides CASCADE;
CREATE TABLE theme_overrides (
    theme_id   TEXT NOT NULL REFERENCES themes (id),
    token_path TEXT NOT NULL REFERENCES tokens (path),
    value      TEXT NOT NULL,
    PRIMARY KEY (theme_id, token_path)
);
CREATE INDEX theme_overrides_token_idx ON theme_overrides (token_path);

-- ---------------------------------------------------------- token_adoption
-- One row per semantic token per snapshot date: is the token actually
-- referenced anywhere in the source tree? Phase 4 snapshot (2026-12-04):
-- 23 of 27 used. Unused: color.success.on, color.warning.on,
-- color.info.on, color.text.inverse.
DROP TABLE IF EXISTS token_adoption CASCADE;
CREATE TABLE token_adoption (
    snapshot_date DATE NOT NULL,
    token_path    TEXT NOT NULL REFERENCES tokens (path),
    used          BOOLEAN NOT NULL,
    PRIMARY KEY (snapshot_date, token_path)
);
CREATE INDEX token_adoption_date_idx ON token_adoption (snapshot_date);
CREATE INDEX token_adoption_used_idx ON token_adoption (snapshot_date, used);

-- --------------------------------------------------------- component_usage
-- Reference counts per component per snapshot date, from scanning the
-- source tree. Phase 4 snapshot (2026-12-04): 182 total uses across
-- 10 components (Button 51, Card 45, Badge 22, Toast 15, Input 13,
-- Progress 9, Table 8, Select 7, Modal 6, Tabs 6).
DROP TABLE IF EXISTS component_usage CASCADE;
CREATE TABLE component_usage (
    snapshot_date DATE NOT NULL,
    component     TEXT NOT NULL,
    uses          INTEGER NOT NULL CHECK (uses >= 0),
    PRIMARY KEY (snapshot_date, component)
);
CREATE INDEX component_usage_date_idx ON component_usage (snapshot_date);

-- ---------------------------------------------------------- theme_coverage
-- Per-theme override coverage per snapshot date: how many of the 27
-- semantic tokens a theme overrides. Phase 4 snapshot (2026-12-04):
-- light 0/27, dark 19/27, sunset 11/27, ocean 14/27, forest 14/27.
DROP TABLE IF EXISTS theme_coverage CASCADE;
CREATE TABLE theme_coverage (
    snapshot_date DATE NOT NULL,
    theme_id      TEXT NOT NULL REFERENCES themes (id),
    overrides     INTEGER NOT NULL CHECK (overrides >= 0),
    total         INTEGER NOT NULL CHECK (total > 0),
    PRIMARY KEY (snapshot_date, theme_id),
    CHECK (overrides <= total)
);
CREATE INDEX theme_coverage_date_idx ON theme_coverage (snapshot_date);

-- ---------------------------------------------------------- contrast_checks
-- Computed WCAG contrast ratios for semantic foreground/background pairs
-- in each theme. fg/bg are dotted token paths (color.text.default).
-- Ratios come from data/contrast-table.json (34 pairs x 3 themes =
-- 102 rows). passes_aa is ratio >= 4.5 (WCAG 2.2 AA, normal text).
-- Phase 4: all 102 pass, 0 failures.
DROP TABLE IF EXISTS contrast_checks CASCADE;
CREATE TABLE contrast_checks (
    theme      TEXT NOT NULL,
    fg         TEXT NOT NULL,
    bg         TEXT NOT NULL,
    ratio      NUMERIC(6, 4) NOT NULL CHECK (ratio >= 1),
    passes_aa  BOOLEAN NOT NULL,
    PRIMARY KEY (theme, fg, bg),
    CHECK (passes_aa = (ratio >= 4.5))
);
CREATE INDEX contrast_checks_theme_idx ON contrast_checks (theme);
CREATE INDEX contrast_checks_failures_idx
    ON contrast_checks (theme, passes_aa);

COMMIT;

-- -------------------------------------------------------------------- views
-- adoption_summary: one row per snapshot with the adoption percent.
CREATE OR REPLACE VIEW adoption_summary AS
SELECT
    snapshot_date,
    COUNT(*) FILTER (WHERE used) AS used_count,
    COUNT(*) AS total,
    ROUND(100.0 * COUNT(*) FILTER (WHERE used) / COUNT(*), 2) AS percent
FROM token_adoption
GROUP BY snapshot_date;

-- component_usage_total: total references and components in use per snapshot.
CREATE OR REPLACE VIEW component_usage_total AS
SELECT
    snapshot_date,
    COALESCE(SUM(uses), 0) AS total_uses,
    COUNT(*) FILTER (WHERE uses > 0) AS components_in_use
FROM component_usage
GROUP BY snapshot_date;

-- theme_coverage_summary: per-theme override percent per snapshot.
CREATE OR REPLACE VIEW theme_coverage_summary AS
SELECT
    snapshot_date,
    theme_id,
    overrides,
    total,
    ROUND(100.0 * overrides / total, 2) AS percent
FROM theme_coverage;

-- contrast_summary: check and failure counts per theme.
CREATE OR REPLACE VIEW contrast_summary AS
SELECT
    theme,
    COUNT(*) AS checks,
    COUNT(*) FILTER (WHERE NOT passes_aa) AS failures
FROM contrast_checks
GROUP BY theme;
