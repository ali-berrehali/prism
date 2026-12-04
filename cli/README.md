# prism-tokens — Prism token validator CLI

A read-only auditor for the Prism design-system token sources. It
answers three questions directly from the repository, with no
network access and no writes to the token files:

1. **Are the tokens sound?** Every `{path}` reference resolves,
   the reference graph has no cycles, and every `$type` matches its
   `$value`.
2. **Are the tokens used?** Semantic token adoption, component
   usage, and theme coverage, measured by scanning the real `src/`
   tree — the same rules as the `/analytics` dashboard
   (`src/lib/analytics.ts`).
3. **Do the published contrast numbers hold up?** The 34 WCAG
   pairs in `data/contrast-table.json` are recomputed from
   `data/resolved-colors.json` and must agree within 0.01 and pass
   AA (4.5:1).

## Build

Rust 1.70+ is enough; the only dependency is `serde_json`, which is
in the local registry cache, so the build works offline:

```sh
cargo build --release --offline
# binary: target/release/prism-tokens
```

Run the tests (98 unit tests plus 18 integration tests against
fixture repositories):

```sh
cargo test --offline
cargo clippy --offline --all-targets   # clean: zero warnings
```

## Run

All commands take an optional `--root <dir>` (default: the current
directory, or the nearest parent containing
`tokens/primitives/color.json`). Output is human-readable text by
default; `--json` and `--csv` are available where they make sense.
Exit code is 0 when the checks pass, 1 when a check fails, 2 for a
usage error or unreadable input.

```sh
# From the repository root:
./cli/target/release/prism-tokens validate
./cli/target/release/prism-tokens adoption
./cli/target/release/prism-tokens contrast
./cli/target/release/prism-tokens report
./cli/target/release/prism-tokens report --json
```

## Commands

### `validate`

Checks every theme view — light, dark, and every file in
`tokens/themes/` — and reports each problem with the token path:

- **unresolved-reference** — a `{path}` reference names a token
  that does not exist in the view.
- **reference-cycle** — a chain of references returns to its start,
  printed as the full chain (`color.a -> color.b -> color.a`).
- **invalid-value** — a literal value does not match its `$type`
  (a `color` that is not a hex colour, a `dimension` that is not a
  length, a `fontWeight` outside 100–900, a `number` that is not a
  number).
- **unknown-type** / **missing-type** / **missing-value** — a leaf
  with an unrecognised, absent, or empty `$type` / `$value`.

Example output on the real repository:

```text
Validation passed: 545 tokens checked across 5 views, 126 references resolved, 0 issues.
```

### `adoption`

Scans the hand-written sources under `src/` (`.tsx` / `.ts` /
`.css`, excluding stories, tests, `__tests__` directories, and the
generated `tokens.css`) and reports:

- **token adoption** over the 27 semantic colour tokens: a token
  counts as used when a source references its CSS variable
  (`--color-surface-default`) or a Tailwind utility built from its
  stem (`bg-surface`, `text-ink-muted`, `bg-brand-on`, ...). The
  `@theme` mapping block in `globals.css` is excluded — it lists
  every token by construction.
- **component usage**: JSX usages of the 10 library components
  (Toast counts `<ToastProvider>` plus `useToast()` calls).
- **theme coverage**: each theme's overrides against the 27
  semantic tokens.

Example output on the real repository:

```text
Token adoption: 23 of 27 tokens used (85%).
Unused tokens (4): color.success.on, color.warning.on, color.info.on, color.text.inverse

Component usage: 182 total.
...
Theme coverage (overrides of the semantic base):
dark    19/27  70%
forest  14/27  52%
ocean   14/27  52%
sunset  11/27  41%
```

The four unused tokens are expected: the tone `on` tokens have no
filled-button form, and `text.inverse` renders only on the primary
fill and its hover state.

`adoption --csv` emits exactly the rows the analytics page exports
(`section,token_or_component,used_or_count`).

### `contrast`

Recomputes all 34 pairs × 3 themes (102 checks) from
`data/resolved-colors.json` with the WCAG 2.2 relative-luminance
formula — the same formula as `src/lib/contrast.ts` — and asserts
each ratio agrees with `data/contrast-table.json` within 0.01 and
meets AA (4.5:1).

Example output on the real repository:

```text
Contrast: 34 pair(s) x 3 theme(s) = 102 check(s), max difference 0.0000 (tolerance 0.01), 0 disagreement(s), 0 AA failure(s).
All 102 checks agree with data/contrast-table.json within 0.01 and pass AA (4.5:1).
```

### `report`

Runs all three legs and prints one verdict. This is the command a
CI job runs: it exits non-zero when any leg fails, and each leg
still reports when another leg cannot run (a missing `data/`
fixture fails only the contrast leg, a missing `src/` tree fails
only the adoption leg).

## Layout

```text
cli/
  Cargo.toml          # serde_json only; std-only argument parsing
  README.md           # this file
  src/
    main.rs           # entry point
    lib.rs            # module map
    cli.rs            # argument parsing, root discovery, dispatch
    tokens.rs         # DTCG parsing, flattening, theme merging
    validate.rs       # references, cycles, $type checks
    adoption.rs       # source scanning (mirrors analytics.ts)
    contrast.rs       # WCAG luminance, ratios, table check
    report.rs         # combined report + output formats
    output.rs         # JSON / CSV / table helpers
  tests/
    cli.rs            # binary integration tests on fixture repos
```

## Design notes

- **No regex engine.** The adoption scan implements the
  TypeScript utility-match boundaries
  (`(?:^|[^A-Za-z0-9_-])(?:bg|text|...)-<stem>(?![A-Za-z0-9_-])`)
  by direct byte scanning, so `bg-surface` does not match
  `bg-surface-muted` and `hover:bg-brand` does match.
- **Deterministic output.** Views, tokens, and issues are sorted,
  and reference cycles are printed in canonical rotation, so two
  runs on the same repository produce identical output.
- **Read-only.** The CLI never writes to the token sources, the
  fixtures, or the source tree.
