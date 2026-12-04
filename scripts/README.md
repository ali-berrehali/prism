# Scripts

Build and tooling scripts for Prism. The JavaScript token pipeline
lives in `build-tokens.mjs` (the original hand-written compiler) and
`build-tokens-sd.mjs` (the Style Dictionary pipeline); this section
covers the Python tooling, which mirrors the TypeScript logic in
`src/lib/` so the token data can be linted, cross-checked, and seeded
independently of the Node build.

All Python here is standard library only, written from scratch for
this project, and runs on Python 3.12. Tests use pytest 7.4.4:

```bash
python3 -m pytest scripts/ -v
```

## Modules

- `prism_tokens.py` — the shared token model: loading the DTCG JSON
  files, flattening them into dotted paths, the reference graph
  (resolution and cycle detection), leaf-type and naming validation,
  duplicate-literal and unused-primitive detection, and theme
  validation mirroring `src/lib/theme-validator.ts`.
- `prism_analytics.py` — the Python mirror of `src/lib/analytics.ts`:
  the utility-stem derivation, the token-usage matcher, source-tree
  loading with `@theme` blocks stripped, component-usage counting
  (Toast via `<ToastProvider>` and `useToast()`), theme coverage, and
  the contrast fixture loaders.
- `token_lint.py`, `check_contrast.py`, `seed.py` — the three CLIs
  below. Each accepts `--repo PATH` (default: the repository root)
  and exits 0 on success, 1 on a failed check, 2 on usage or input
  problems.

## Token linter — `token_lint.py`

```bash
python3 scripts/token_lint.py
python3 scripts/token_lint.py --json > lint-report.json
python3 scripts/token_lint.py --quiet
```

Lints the real token files (`tokens/primitives/*.json`,
`tokens/semantic/*.json`, `tokens/themes/*.json`):

1. **Reference resolution** — every `{reference}` must point at an
   existing token path (error).
2. **Reference cycles** — a chain that loops back on itself is an
   error, reported with the full cycle path (`a -> b -> a`).
3. **Leaf types** — every leaf must carry a valid `$type` for its
   value: colour leaves a hex colour or a reference, dimension
   leaves a number or a CSS length such as `24px`, number leaves
   numeric, font weights 100–900 or a keyword, font families a
   non-empty string (error).
4. **Naming conventions** — dotted paths must be lowercase, with no
   spaces and no empty segments (error).
5. **Duplicate literal values** — a semantic or theme token whose
   literal hex value copies a primitive colour should reference that
   primitive instead (warning).
6. **Unused primitives** — a primitive colour no semantic token or
   theme ever references is reported (informational; dead weight in
   the palette, not a breakage).
7. **Theme validation** — every leaf in the dark overrides and in
   each theme file must be an existing semantic token path, and its
   value a hex colour or a valid `{reference}` (error), with the same
   rules as `src/lib/theme-validator.ts`.

Warnings and informational notes do not fail the lint; only errors
do. On the current token set the linter reports 0 errors, 0 warnings,
and 13 unused primitives: the whole cyan and lime families (never
used by any semantic token or theme), `color.neutral.400`,
`color.neutral.500`, and `color.violet.900`.

## Contrast cross-check — `check_contrast.py`

```bash
python3 scripts/check_contrast.py
python3 scripts/check_contrast.py --json > contrast-report.json
python3 scripts/check_contrast.py --tolerance 0.005
```

Recomputes every WCAG 2.2 contrast ratio from the canonical fixture
`data/resolved-colors.json` (74 tokens x 3 themes) for the 34 pairs in
`data/contrast-table.json`, using the same relative-luminance formula
as `luminance` / `contrastRatio` in `src/lib/contrast.ts`, and
asserts agreement with the table within the tolerance (default 0.01,
the rounding slack of the table's 4-decimal-place ratios). It reports
the worst absolute deviation, the AA pass count, and the lowest ratio
with its pair and theme.

On the current fixtures: **102/102 checks agree within 0.01**
(worst deviation 0.0000) and **102/102 pass AA** (threshold 4.5:1);
the lowest ratio is 4.5097 (`color-warning-text` on
`color-warning-muted`, light theme).

## Seed generator — `seed.py`

```bash
python3 scripts/seed.py
python3 scripts/seed.py --verify
python3 scripts/seed.py --out-json /tmp/seed.json --out-sql /tmp/seed.sql
```

Emits the analytics snapshot the SQL schema will load:

- `data/analytics-seed.json` — token adoption rows, component usage
  rows, theme coverage rows, and contrast check rows, plus the
  summary figures and one row per token (167) with its source file.
- `data/analytics-seed.sql` — the same data as SQL INSERT statements
  for the tables `tokens`, `token_adoption`, `component_usage`,
  `theme_coverage`, and `contrast_checks`.

Nothing is hardcoded. Adoption and usage rows are derived by scanning
the real `src/` tree with the same rules as `src/lib/analytics.ts`
(CSS variable or Tailwind utility stem, `@theme` block excluded);
theme rows come from counting the leaves in the real token files;
contrast rows come from `data/contrast-table.json` (34 pairs x 3
themes = 102 checks). `--verify` asserts the derived numbers equal
the documented Phase 4 figures and exits non-zero on any mismatch:

- Token adoption **23/27 (85%)**; unused: `success.on`,
  `warning.on`, `info.on`, `text.inverse`.
- Component usage **182 total**: Button 51, Card 45, Badge 22, Toast
  15, Input 13, Progress 9, Table 8, Select 7, Modal 6, Tabs 6.
- Theme coverage: light 0/27, dark 19/27 (70%), sunset 11/27 (41%),
  ocean 14/27 (52%), forest 14/27 (52%).
- Contrast checks: **102/102 pass AA**.

Schema note: `db/schema.sql` (and `db/README.md`) does not exist yet,
so the SQL uses the table and column names from the Phase 5 brief and
says so in its header comment. If the schema appears with different
names, update `TABLE_COLUMNS` in `seed.py` and re-run.

## Tests

`test_prism_tokens.py`, `test_prism_analytics.py`,
`test_token_lint.py`, `test_check_contrast.py`, and `test_seed.py`
cover reference resolution, cycle detection, type validation, naming,
unused-primitive detection, theme validation errors, contrast
agreement, and the seed generator's derived figures against the Phase
4 numbers. Run them with `python3 -m pytest scripts/ -v`.
