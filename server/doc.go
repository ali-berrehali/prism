// Package main implements prism-server, an HTTP JSON API that serves the
// real Prism design-system data: DTCG design tokens, per-theme resolved
// colours, WCAG contrast ratios, and adoption analytics computed by
// scanning the real source tree.
//
// The token loading and reference resolution here is a genuine port of
// src/lib/tokens.ts and src/lib/contrast.ts; the analytics is a genuine
// port of src/lib/analytics.ts and src/lib/analytics-data.ts. Only the
// Go standard library is used: net/http and encoding/json, no external
// dependencies.
//
// Layout of the package:
//
//	tokens.go    - DTCG loading, flattening, {reference} resolution, themes
//	contrast.go  - WCAG relative luminance, contrast ratios, the 34 pairs
//	analytics.go - token adoption, component usage, theme coverage, CSV
//	server.go    - the Store, HTTP routing, handlers, JSON error envelope
//	main.go      - flags, startup, request logging
//
// The server root is the repository root: it expects tokens/ and src/
// underneath it. Pass --root to point at another checkout, and --port
// to choose the listen port (default 8080).
package main
