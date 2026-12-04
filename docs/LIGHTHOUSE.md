# Lighthouse — Prism

Lighthouse audits of the production build (`npm run build` + `npm run
start`), run 4 December 2026 with Lighthouse 13.7.0 and Playwright's
Chromium as the Chrome binary
(`~/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, via the
`CHROME_PATH` environment variable — Lighthouse 13 no longer accepts
`--chrome-path`).

Command shape (per page):

```sh
CHROME_PATH=$HOME/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome \
  npx lighthouse http://localhost:3000/<page> \
  --only-categories=performance,accessibility,best-practices,seo \
  --output=json --output-path=/tmp/lh-<page>.json \
  --chrome-flags="--headless --no-sandbox"
```

## Final scores (4 Dec 2026, after the axe-core fix below)

| Page | Performance | Accessibility | Best practices | SEO |
| --- | --- | --- | --- | --- |
| `/` (home) | 80 | 100 | 100 | 100 |
| `/tokens` | 78 | 100 | 100 | 100 |
| `/analytics` | 81 | 100 | 100 | 100 |

Target was ≥ 90 in every category on every page. Accessibility, best
practices, and SEO meet it on all three pages. **Performance does not:
it sits at 78–81.**

Re-audit 4 Dec 2026 (same build, after the token-search feature was
added to Token Studio): home **82**, `/tokens` **78**, `/analytics`
**81** — inside the ±5 run-to-run variance noted below.

## Why performance is below 90 — and what was fixed

### Fixed: axe-core shipped to every page (real defect)

The first runs scored home 82, `/tokens` 78, `/analytics` 81, with
"Reduce unused JavaScript" estimating **210 KiB** of savings. The
bulk was axe-core: a 661 KB chunk (181 KiB transferred) that was
**100% unused on every page except `/accessibility`**, where the live
axe report lives. Cause: `src/components/a11y/AxeReport.tsx` imported
axe-core statically, and Next prefetches linked routes, so the
accessibility page's JavaScript was downloaded and parsed on every
page visit.

Fix (4 Dec 2026): axe-core is now loaded with a dynamic
`await import("axe-core")` inside the scan function, only when a scan
actually runs. After the fix, unused JavaScript fell from 210 KiB to
**30 KiB**, the axe chunk no longer appears in any page's initial
HTML, and the live axe report still completes with 0 violations
(verified by `tests/axe-a11y.spec.ts` and the E2E accessibility
scenario). No other page behaviour changed.

### Remaining: framework hydration under throttling (not a product defect)

After the fix, performance is unchanged within run-to-run noise:
home re-runs measured 72, 79, 80, 83, and 84 (median ~80). The
remaining cost is Total Blocking Time of 620–1,060 ms, and the long
tasks behind it are all Next.js/React framework work — the app
bootstrap and route chunks, the document itself, and unattributed
main-thread work — plus ~500 ms of style and layout. There is no
further application-code defect in the profile: no render-blocking
product asset, no unoptimized image, no missing `font-display`
(Press Start 2P already uses `font-display: swap`), no third-party
script. LCP is 0.8–0.9 s, FCP 0.8 s, CLS 0–0.065 on every page.

Lighthouse's default run simulates a mid-tier mobile device with 4x
CPU throttling, on a VM with 1.5 shared CPUs; that throttling
multiplies the framework's parse, evaluation, and hydration cost.
Reaching 90 here would need framework-level changes (for example a
different rendering strategy), not a product fix, so the score is
recorded honestly instead of chased with cosmetic changes.

## Key metrics (final run)

| Page | FCP | LCP | TBT | CLS | Speed Index |
| --- | --- | --- | --- | --- | --- |
| `/` | 0.8 s | 0.8 s | 880 ms | 0.001 | ~1.2 s |
| `/tokens` | 0.8 s | 0.8 s | 980 ms | 0.065 | ~0.9 s |
| `/analytics` | 0.8 s | 0.8 s | 830 ms | 0 | ~0.8 s |

## How to re-run

Build, start the production server, run the command above for each
page, and update the table. Expect ±5 points of run-to-run variance
on performance; accessibility, best practices, and SEO should stay
at 100.
