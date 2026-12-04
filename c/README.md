# Prism Guard — C Token / Contrast Evaluator

A native guardrail evaluator for the Prism design system. It enforces
the real WCAG 2.2 contrast policy on the real token values, in C,
with no dependencies beyond libc and libm. It is the C port of the
TypeScript evaluator in `src/lib/contrast.ts` — same formula, same
thresholds, same data files — so the two implementations cross-check
each other.

## What it does

- **Relative luminance and contrast ratio** (WCAG 2.2) for `#rrggbb`
  colours: each sRGB channel is linearised with threshold `0.03928`
  and exponent `2.4`, then weighted `0.2126 / 0.7152 / 0.0722`.
  Ratio is `(L1 + 0.05) / (L2 + 0.05)` for the lighter over the
  darker luminance: 21.0 for black on white, 1.0 for a colour
  against itself.
- **Strict hex parsing**, including the 3-digit `#rgb` form
  (`#abc` is `#aabbcc`). Bad length, non-hex characters, a missing
  colour, or a double `#` are rejected with a distinct error code.
- **Policy verdicts**: AA normal text **4.5**, AA large text **3.0**,
  AAA normal text **7.0**. A ratio of 4.4999 is AA large only; 7.0
  is AAA.
- **Full-table check**: recomputes all **34 pairs x 3 themes = 102**
  ratios from `data/resolved-colors.json` and compares each against
  the expected ratio in `data/contrast-table.json`. A check passes
  only when it meets AA normal text **and** agrees with the table
  within **0.01** (the table ratios are rounded to 4 decimal
  places). The worst deviation is reported.

## Layout

```
c/
  Makefile                  make / make test / make clean
  README.md                 this file
  include/prism/guard.h     public API: errors, luminance, policy,
                            JSON reader, loaders, full-table check
  src/guard.c               the library (no third-party code)
  src/main.c                the prism-guard CLI
  tests/test_guard.c        assert-based test harness
  build/                    build output (git-ignored)
```

## Build

Requires gcc 13.3 (C11). The build is warning-free under
`-Wall -Wextra -Werror` and links `-lm`.

```sh
cd c
make        # builds build/prism-guard
make test   # builds and runs the test harness
make clean  # removes build/
```

## CLI

Run from the repository root (default data paths are
`data/resolved-colors.json` and `data/contrast-table.json`); running
from `c/` works too, via a `../data/...` fallback. Explicit paths
are used exactly as given.

```sh
# Gate: exit 0 only when all 102 checks pass AA and agree with the table
prism-guard check
prism-guard check --colors data/resolved-colors.json --table data/contrast-table.json

# One pair: ratio plus AA / AAA verdicts
prism-guard ratio "#0f172a" "#ffffff"
prism-guard ratio "#64748b" "#ffffff"

# List the resolved colours of one theme
prism-guard theme light
prism-guard theme dark
prism-guard theme sunset

prism-guard help
```

`check` prints one `FAIL` line per failing pair (theme, foreground
and background tokens, computed ratio, expected ratio, deviation,
and the AA threshold), then a summary: checks run, AA pass count,
table-agreement count, and the worst deviation with the pair it
came from. Exit code is 0 only when every check passes; otherwise
1 (2 for a usage error).

Example output on the shipped data:

```
Checked 102 pair x theme combinations (34 pairs x 3 themes).
AA normal text (>= 4.5): 102/102 passed.
Agreement with table (within 0.01): 102/102.
Worst deviation: 0.000048 (sunset color-warning-text on color-warning-muted, computed 8.1474, expected 8.1474).
PASS: all 102 checks pass AA and agree with the table.
```

## Library

Link `src/guard.c` with `-Iinclude -lm` and include
`prism/guard.h`. The main entry points:

- `prism_parse_hex(hex, rgb)` — strict hex parsing.
- `prism_luminance_hex(hex, &out)` / `prism_contrast_ratio_hex(fg, bg, &out)`
- `prism_verdict_for(ratio)`, `prism_passes_aa_normal(ratio)` — policy.
- `prism_json_parse(text, &tree, errbuf, size)` — the JSON reader.
- `prism_load_resolved_colors(path, &colors, ...)` — 74 tokens x 3 themes.
- `prism_load_contrast_table(path, &table, ...)` — 34 pairs x 3 themes.
- `prism_check_table(colors, table, 0.01, &report, ...)` — the
  full-table check; free the report with `prism_check_report_free`.

Every function that can fail returns a `prism_error` code;
`prism_error_string(code)` describes it. Loaders write a detailed
message (file, theme, token) into the caller-supplied error buffer.

## The JSON reader

Hand-written recursive-descent parser in `src/guard.c`, no external
library. It reads the JSON subset the Prism data files use: objects,
arrays, strings, numbers, `true` / `false` / `null`, nested to a
bounded depth. Documented limits, enforced by the parser:

- String escapes: only `\"` and `\\` are recognised. Any other
  escape (for example `\n`, `\uXXXX`) is a parse error. The Prism
  data files contain no escapes, so this is safe there.
- Control characters inside strings are rejected.
- Nesting deeper than `PRISM_JSON_MAX_DEPTH` (64) is rejected.
- Numbers are parsed with `strtod` and stored as `double`.
- Duplicate object keys: the first occurrence wins on lookup.
- Trailing characters after the top-level value are an error.

## Policy

The policy this tool enforces is the Prism contrast policy from
Phase 3: every text-on-fill pair the system stands behind must meet
WCAG 2.2 AA for normal text (4.5:1) in every theme. The 34 pairs
are the same ones listed in `src/lib/contrast.ts` — body and
secondary text on surfaces, inverse text on interactive fills,
button labels on their fills, and tone text (`success`, `warning`,
`danger`, `info`) on muted fills and surfaces. Pairs the system
never renders (for example white `on` text on a white surface) are
not pairs and are not checked.

## Tests

`make test` runs `tests/test_guard.c`: known luminance values
(black 0.0, white 1.0, pure primaries at their WCAG weights,
mid-grey), known ratios (black/white 21.0, same colour 1.0, the
spot check `#0f172a` on `#ffffff` = 17.8525), 3-digit equivalence,
bad-hex rejection, verdict boundaries, JSON reader fixtures
(including the escape limit), and the full-table agreement check
against the real data files — plus a negative control that corrupts
one expected ratio and proves the comparison catches it.
