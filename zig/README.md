# prism-theme — Prism theme inspector (Zig)

A small command-line tool that inspects the real Prism theme files and
reports on them. It is the Zig piece of the Prism polyglot step: real,
tested, documented code that is genuinely used to verify the design
system's themes, not a demo.

## What it reads

Everything comes from the repository itself, relative to the repository
root (found by walking up from the working directory, or via `--root` /
`PRISM_ROOT`):

- `tokens/semantic/color.json` — the 27 base semantic colour tokens (light)
- `tokens/semantic/color.dark.json` — the 19 dark overrides
- `tokens/themes/sunset.json` — the 11 Sunset overrides
- `tokens/themes/ocean.json` — the 14 Ocean overrides
- `tokens/themes/forest.json` — the 14 Forest overrides
- `tokens/primitives/color.json` — the primitive palette references resolve to
- `data/resolved-colors.json` — canonical resolved hex per theme (light, dark, sunset)
- `data/contrast-table.json` — canonical WCAG ratios for the 34 pairs

Token files use the DTCG shape: nested objects whose leaves carry
`$type` and `$value`. Values are hex colours or `{dotted.path}`
references, which the tool resolves through the primitives (chains
included). Ocean and Forest have no rows in `data/resolved-colors.json`,
so their values resolve through the same primitives — the same rule the
web marketplace uses.

## Build

Requires Zig 0.17.1 (no external dependencies):

```sh
zig build          # produces zig-out/bin/prism-theme
zig build test     # runs the unit tests
./zig-out/bin/prism-theme list
```

## Commands

```sh
prism-theme list
prism-theme show <theme>
prism-theme diff <theme-a> <theme-b>
prism-theme contrast <theme>
```

`list` prints every theme with its override count and its coverage of
the 27 semantic tokens. It reproduces the Phase 4 figures:
dark 19/27 = 70%, ocean 14/27 = 52%, forest 14/27 = 52%,
sunset 11/27 = 41%, light 0/27 = 0%.

`show <theme>` prints every override in that theme: token path, raw
value as written in the theme file, and the resolved hex colour (from
`data/resolved-colors.json` when the fixture covers the theme,
otherwise resolved through the primitives).

`diff <theme-a> <theme-b>` prints the semantic tokens whose effective
colour differs between the two themes, with both resolved values.

`contrast <theme>` computes the WCAG contrast ratio of all 34 pairs
from the theme's effective colours (relative-luminance formula, the
same one the web checker uses), reports AA pass/fail per pair, and —
for light, dark and sunset — compares each computed ratio with
`data/contrast-table.json` and reports the maximum deviation (the
fixture agrees within 0.01). The six button-label pairs (a `*.on`
token on its fill) are marked with `*` and summarised separately.

## Output

Human-readable text by default. `--json` switches `list`, `show` and
`diff` to machine-readable JSON.

Exit codes: 0 on success, 1 when a file cannot be read or resolved,
2 on usage errors (unknown command, unknown theme, missing argument).

## Examples

```sh
$ prism-theme list
Prism themes (27 semantic colour tokens)
ID      NAME    OVERRIDES  COVERAGE
light   Light   0/27       0%
dark    Dark    19/27      70%
sunset  Sunset  11/27      41%
ocean   Ocean   14/27      52%
forest  Forest  14/27      52%
Average coverage: 43% (58 of 135 token slots overridden)

$ prism-theme show sunset
Theme sunset (Sunset) — 11 overrides (41% of 27 semantic tokens)
color.border.default    {color.amber.300}  ->  #fcd34d
...

$ prism-theme diff light dark
Diff light vs dark — 19 of 27 tokens differ
color.surface.default   light #ffffff  ->  dark #0f172a
...

$ prism-theme contrast dark
Contrast spot-check — dark (AA threshold 4.5:1; * = button label pair)
* color-interactive-on on color-interactive-default    9.6702  PASS  Primary button label.
...
34/34 pairs pass AA.
Button label spot-check: 6/6 pass AA.
Fixture agreement (data/contrast-table.json): max deviation 0.0000 over 34 pairs — within 0.01: yes
```

## Layout

- `build.zig`, `build.zig.zon` — build script, no dependencies
- `src/main.zig` — argument parsing, commands, text/JSON output
- `src/tokens.zig` — DTCG parsing, flattening, `{reference}` resolution
- `src/themes.zig` — theme registry, store loading, coverage, diff
- `src/contrast.zig` — WCAG luminance/ratio math and the 34-pair table
- `src/resolved.zig` — reading `data/resolved-colors.json` and `data/contrast-table.json`
- `src/root.zig` — locating the repository root

## Notes

- Zig 0.17 moved the standard library to the new `std.Io` model
  (`std.fs.cwd`, `std.process.argsAlloc`, `std.process.getEnvVarOwned`
  and `Build.args` are all gone). The CLI takes `std.process.Init` in
  `main` and threads one `std.Io` through every file read; tests build
  theirs with `std.Io.Threaded.init(gpa, .{})`.
- Test quirk (Zig 0.17.1): in the full test binary the `"#0f172a"`
  string literal reads back as `0xAA` bytes, so two tests build that
  hex value from a byte array instead (see the comments in
  `src/contrast.zig` and `src/resolved.zig`). The CLI itself is
  unaffected — it reads every hex value from the token files, and
  `contrast` agrees with the fixture to 0.0000 on all three themes.
- `zig build run` cannot forward arguments in Zig 0.17 (`Build.args`
  was removed); run `./zig-out/bin/prism-theme` directly.
