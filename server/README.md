# prism-server

An HTTP JSON API that serves the real Prism design-system data: DTCG
design tokens, per-theme resolved colours, WCAG contrast ratios, and
adoption analytics computed by scanning the real source tree.

It is a genuine port of the TypeScript logic into Go — the token
loading and reference resolution of `src/lib/tokens.ts` and
`src/lib/contrast.ts`, and the analytics of `src/lib/analytics.ts`
and `src/lib/analytics-data.ts` — using only the Go standard library
(`net/http`, `encoding/json`). No external dependencies.

## What it serves

- **Tokens** — all 109 token rows (47 primitive colours, 35
  dimensions, 27 semantic colours) read from the real DTCG sources
  under `tokens/`, with `{reference}` values resolved against the
  primitive palette the same way `src/lib/contrast.ts` resolves them.
- **Themes** — the five themes (Light, Dark, Sunset, Ocean, Forest)
  with override counts and coverage over the 27 semantic tokens.
- **Contrast** — the 34 text-on-fill pairs x 3 themes (light, dark,
  sunset), computed from the resolved token values with the WCAG 2.2
  relative-luminance formula. The table agrees with the canonical
  fixture `data/contrast-table.json` within 0.01 on every ratio.
- **Analytics** — token adoption (used/total/percent over the 27
  semantic colour tokens, with the `@theme` mapping block excluded
  from the scan), component usage counts for the 10 components
  (Toast counted via `<ToastProvider>` + `useToast()`), and theme
  coverage — all recomputed from the real `src/` tree on every
  request, exactly like the `/analytics` page.

## Run it

Requires Go 1.22 or later. From this directory:

```sh
go build -o prism-server .
./prism-server --root .. --port 8080
```

- `--root` is the repository root holding `tokens/` and `src/`.
  It defaults to the working directory, so running from the repo
  root needs no flag at all.
- `--port` defaults to 8080.

The server logs one line per request (`METHOD path status
duration`) and exits non-zero at startup when a token source is
missing or broken, instead of serving half a design system.

## Endpoints

All endpoints are `GET` and return JSON, except the CSV export.
Errors are clean JSON: `{"error": "..."}` with status 400 (bad
query value), 404 (unknown route, token, or theme), 405 (wrong
method), or 500 (the repo data itself failed to load or resolve).

### `GET /health`

Liveness plus token/theme counts.

```sh
curl localhost:8080/health
```

```json
{"status":"ok","service":"prism-server","tokenCount":109,"themeCount":5,"root":"/home/hatch/workspace/project6-design-system"}
```

### `GET /api/tokens`

All 109 token rows: `path`, `type`, `value` (raw), `resolvedValue`,
`group` (`primitive-color`, `dimension`, `semantic-color`),
`cssVariable`, and `utilityStem` for semantic colour tokens.
Optional `?group=primitive|dimension|semantic|all` filters to one
group; any other value is a 400.

```sh
curl "localhost:8080/api/tokens?group=semantic"
```

```json
{"count":27,"tokens":[{"path":"color.border.default","type":"color","value":"{color.neutral.200}","resolvedValue":"#e2e8f0","group":"semantic-color","cssVariable":"--color-border-default","utilityStem":"line"}]}
```

### `GET /api/tokens/:path`

One token by dotted path, resolved.

```sh
curl localhost:8080/api/tokens/color.surface.default
```

```json
{"path":"color.surface.default","type":"color","value":"{color.neutral.0}","resolvedValue":"#ffffff","group":"semantic-color","cssVariable":"--color-surface-default","utilityStem":"surface"}
```

Unknown paths are a 404: `{"error":"unknown token: color.nope"}`.

### `GET /api/themes`

The five themes with override counts and coverage percentages.

```sh
curl localhost:8080/api/themes
```

```json
{"count":5,"themes":[{"id":"light","name":"Light","overrides":0,"total":27,"percent":0},{"id":"dark","name":"Dark","overrides":19,"total":27,"percent":70},{"id":"sunset","name":"Sunset","overrides":11,"total":27,"percent":41},{"id":"ocean","name":"Ocean","overrides":14,"total":27,"percent":52},{"id":"forest","name":"Forest","overrides":14,"total":27,"percent":52}]}
```

### `GET /api/themes/:id`

One theme's overrides, each resolved against the primitives.

```sh
curl localhost:8080/api/themes/sunset
```

```json
{"id":"sunset","name":"Sunset","overrides":11,"total":27,"percent":41,"tokens":[{"path":"color.interactive.default","type":"color","value":"{color.rose.500}","resolvedValue":"#e11d48","group":"semantic-color","cssVariable":"--color-interactive-default","utilityStem":"brand"}]}
```

### `GET /api/contrast`

The 34-pair x 3-theme contrast table: ratios rounded to 4 decimal
places, per-theme AA verdicts, and the pass count (102/102 checks
in the current token set). Optional `?theme=light|dark|sunset`
narrows the table to one theme.

```sh
curl localhost:8080/api/contrast
```

```json
{"aaThreshold":4.5,"themes":["light","dark","sunset"],"pairs":[{"fg":"color-text-default","bg":"color-surface-default","intent":"Body text on the default surface.","ratios":{"light":17.8525,"dark":17.0629,"sunset":14.7409},"passesAA":{"light":true,"dark":true,"sunset":true}}],"passCount":102,"totalChecks":102}
```

### `GET /api/analytics`

The full analytics report, in the same shape as the
`AnalyticsReport` type in `src/lib/analytics-data.ts`: token
adoption rows plus used/total/percent, component usage rows,
theme coverage rows, and the totals.

```sh
curl localhost:8080/api/analytics
```

```json
{"adoption":{"rows":[{"path":"color.border.default","used":true}],"usedCount":23,"total":27,"percent":85},"usage":[{"name":"Button","count":51}],"coverage":[{"id":"dark","name":"Dark","overrides":19,"total":27,"percent":70}],"componentsInUse":10,"componentTotal":10,"themeCount":5}
```

Current verified figures on the real repo: adoption **85% (23 of
27)** — unused are `success.on`, `warning.on`, `info.on`, and
`text.inverse`; component usage **182 total** (Button 51, Card 45,
Badge 22, Toast 15, Input 13, Progress 9, Table 8, Select 7, Modal
6, Tabs 6); coverage dark 70%, Ocean 52%, Forest 52%, Sunset 41%,
Light 0%.

### `GET /api/analytics.csv`

The same report as CSV, in the exact shape `buildAnalyticsCsv`
produces: header `section,token_or_component,used_or_count`, one
row per semantic token, then one row per component (38 lines).

```sh
curl localhost:8080/api/analytics.csv
```

```csv
section,token_or_component,used_or_count
token adoption,color.border.default,used
token adoption,color.success.on,unused
component usage,Button,51
component usage,Progress,9
```

## Tests

```sh
go test ./...
go vet ./...
gofmt -l .
```

The suite covers token loading and reference resolution (including
unknown references and cycles), the utility-stem and usage rules,
adoption on a hand-built fixture file tree with hand-computed
expectations, component counting including the Toast special case,
contrast agreement with `data/contrast-table.json` within 0.01,
resolved colours against `data/resolved-colors.json`, and every
endpoint via `httptest` (status codes, body shapes, the real CSV
header and row count, and the real repo figures: 85% adoption,
182 usages).
