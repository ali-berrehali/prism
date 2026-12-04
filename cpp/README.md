# Prism — C++ contrast library

A clean-room C++ port of the WCAG 2.2 contrast math in
`src/lib/contrast.ts`, with a `prism-contrast` command-line tool. It
computes contrast ratios from the real Prism token values — not from
literals — and proves it agrees with the TypeScript implementation.

## Layout

| File | What it is |
| --- | --- |
| `include/prism/contrast.hpp` | Public API: hex parsing, luminance, ratios, verdicts, loaders, table computation |
| `src/contrast.cpp` | The library implementation |
| `include/prism/json.hpp` | Small hand-written JSON reader (no external library) |
| `src/json.cpp` | The JSON reader implementation |
| `src/main.cpp` | The `prism-contrast` CLI |
| `tests/test_contrast.cpp` | Assert-based test harness |
| `Makefile` | `make` / `make test` / `make clean` |

The library reads the canonical fixtures from the repo's `data/`
directory at run time:

- `data/resolved-colors.json` — 74 tokens x 3 themes (light, dark,
  sunset), each a `"#rrggbb"` hex value.
- `data/contrast-table.json` — the 34 semantic text-on-fill pairs with
  the ratios the TypeScript implementation recorded, to 4 decimal
  places, plus the AA threshold (4.5).

## The math (identical to `src/lib/contrast.ts`)

Relative luminance of an sRGB colour:

1. Each channel is divided by 255, then linearised: values at or below
   `0.03928` are divided by `12.92`; larger values use
   `((v + 0.055) / 1.055) ^ 2.4`.
2. The linear channels are weighted `0.2126` (red), `0.7152` (green),
   `0.0722` (blue).

Contrast ratio between two colours:

```
(Llighter + 0.05) / (Ldarker + 0.05)
```

so black on white is exactly `21.0` and any colour on itself is `1.0`.

Verdicts (WCAG 2.2): **AA** normal text `>= 4.5`, **AA large** text
`>= 3.0`, **AAA** normal text `>= 7.0`. A ratio exactly on a boundary
belongs to the higher level.

Reference values the tests assert (computed independently from the
same formula):

| Colour | Luminance |
| --- | --- |
| `#000000` | 0.0 |
| `#ffffff` | 1.0 |
| `#ff0000` | 0.2126 |
| `#00ff00` | 0.7152 |
| `#0000ff` | 0.0722 |
| `#808080` | 0.2158605001 |
| `#777777` | 0.1844749945 |

## Build

Requires g++ 13.3 (C++17). No dependencies beyond the standard library.

```sh
cd cpp
make            # builds build/prism-contrast
make test       # builds and runs the test suite
make clean      # removes build/
```

The build uses `-Wall -Wextra` and must produce no warnings.

## CLI

Run from the repo root (the default `--data-dir` is `data`):

```sh
# Full table: 34 pairs x 3 themes, text format
./cpp/build/prism-contrast table

# Machine-readable output, one theme only
./cpp/build/prism-contrast table --format json --theme dark
./cpp/build/prism-contrast table --format csv --theme light

# AA gate: exits 0 when every selected cell passes, 1 otherwise
./cpp/build/prism-contrast check
./cpp/build/prism-contrast check --theme sunset

# One pair: colours, or token names resolved through the theme data
./cpp/build/prism-contrast pair color-text-default color-surface-default
./cpp/build/prism-contrast pair '#0f172a' '#ffffff' --theme light
./cpp/build/prism-contrast pair '#777777' '#ffffff'
```

`table` prints the ratio per theme plus the worst verdict across the
selected themes; `check` prints the pass count, the lowest ratio, and
every failing cell; `pair` prints the ratio with its AA / AA-large /
AAA verdicts. Exit codes: `0` success (or a clean check), `1` AA
failures found by `check`, `2` usage error or unreadable data.

Example output (real data):

```
$ ./cpp/build/prism-contrast check
102/102 checks pass AA 4.5:1 (lowest ratio 4.51:1, color-warning-text on color-warning-muted (light)).
$ ./cpp/build/prism-contrast pair color-text-default color-surface-default --theme light
light: #0f172a on #ffffff = 17.8525:1 (AAA; AA pass, AA large pass, AAA pass)
```

## The agreement check

The test suite's key test recomputes the full 34-pair x 3-theme table
from `data/resolved-colors.json` in C++ and compares every cell with
the ratio recorded in `data/contrast-table.json` (the TypeScript
result). The maximum absolute deviation must stay within `0.01` —
the fixture stores ratios to 4 decimal places, so this is generous;
in practice the two implementations agree to a few 1e-4. If a token
value or the formula ever drifts in one language, this test fails
first.

Run it with `make test`. It also covers: known luminance and ratio
values, 3-digit vs 6-digit hex equivalence, bad-hex rejection,
verdict boundaries, JSON reader correctness (escapes, surrogate
pairs, duplicate keys, malformed input), and the AA gate on the real
data (102/102 pass).

## JSON reader — documented limits

`include/prism/json.hpp` is a strict RFC 8259 reader written for the
two fixture files. It handles objects, arrays, strings, numbers,
`true`/`false`/`null`, all string escapes including `\uXXXX` surrogate
pairs, and nesting up to 128 levels. It deliberately does **not**
support: duplicate keys (last value wins, silently), exact decimal
preservation (every number becomes a `double`), comments, trailing
commas, or single quotes. Parse errors carry the byte offset, line,
and column. The fixture files are under 10 KB, so the whole document
is held in memory as a value tree.

## Library use

```cpp
#include "prism/contrast.hpp"

prism::ThemeColors themes = prism::loadResolvedColors("data/resolved-colors.json");
auto fixture = prism::loadContrastTable("data/contrast-table.json");

std::vector<prism::ContrastPair> pairs;
for (const auto& expected : fixture.pairs) pairs.push_back(expected.pair);

std::vector<prism::PairResult> table = prism::computeContrastTable(themes, pairs);
double ratio = prism::contrastRatio("#0f172a", "#ffffff");  // 17.8525
bool ok = prism::meetsAa(ratio);                            // true
```

All errors are reported as `prism::ContrastError` (a
`std::runtime_error`) with a message naming the bad value, token, or
file.
