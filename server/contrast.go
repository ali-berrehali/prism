package main

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// Contrast is the single home of the WCAG relative-luminance formula
// and of the semantic text-on-fill pairs the system stands behind.
// It is a genuine port of src/lib/contrast.ts: the same luminance
// formula, the same 34 pairs with the same design intent, the same
// 4.5:1 AA threshold for normal text.
//
// Two views of the same truth exist in the repo: this file resolves
// the DTCG *sources* into per-theme hex maps and computes ratios from
// them, while the Vitest suite parses the *built* src/app/tokens.css
// and asserts the same pairs there. data/contrast-table.json is the
// canonical fixture both views must agree with (ratios to 4 decimal
// places); the tests in contrast_test.go check this server against
// that fixture within 0.01.

// ContrastThemes are the three themes contrast is asserted for.
var ContrastThemes = []string{"light", "dark", "sunset"}

// AAThreshold is the WCAG 2.2 AA ratio for normal text.
const AAThreshold = 4.5

// Luminance returns the WCAG 2.2 relative luminance of a #rrggbb
// colour. The channel linearisation uses the 0.03928 breakpoint,
// exactly as in contrast.ts.
func Luminance(hex string) (float64, error) {
	c := strings.TrimPrefix(hex, "#")
	if len(c) != 6 {
		return 0, fmt.Errorf("invalid hex colour %q: expected #rrggbb", hex)
	}
	channel := func(i int) (float64, error) {
		v, err := strconv.ParseInt(c[i:i+2], 16, 0)
		if err != nil {
			return 0, fmt.Errorf("invalid hex colour %q: %w", hex, err)
		}
		srgb := float64(v) / 255
		if srgb <= 0.03928 {
			return srgb / 12.92, nil
		}
		return math.Pow((srgb+0.055)/1.055, 2.4), nil
	}
	r, err := channel(0)
	if err != nil {
		return 0, err
	}
	g, err := channel(2)
	if err != nil {
		return 0, err
	}
	b, err := channel(4)
	if err != nil {
		return 0, err
	}
	return 0.2126*r + 0.7152*g + 0.0722*b, nil
}

// ContrastRatio returns the WCAG contrast ratio between two #rrggbb
// colours: (lighter + 0.05) / (darker + 0.05).
func ContrastRatio(fg, bg string) (float64, error) {
	l1, err := Luminance(fg)
	if err != nil {
		return 0, err
	}
	l2, err := Luminance(bg)
	if err != nil {
		return 0, err
	}
	return (math.Max(l1, l2) + 0.05) / (math.Min(l1, l2) + 0.05), nil
}

// ContrastPair is one text-on-fill combination the system stands
// behind, with the design intent that makes the pairing a real
// candidate. Not every cartesian combination is one: white "on" text
// on a white surface, or success text on a warning fill, is never a
// rendered combination, so asserting on it would test a combination
// the system forbids by construction.
//
//   - text-default: body text on any surface and inside muted tone regions.
//   - text-muted: secondary text on surfaces (the neutral Badge renders
//     it on surface-raised, so that pair is in scope).
//   - text-inverse: text on filled interactive surfaces only, the
//     primary fill and its hover state. It is not defined for danger
//     (danger has its own dedicated danger-on token) or for
//     success/warning/info fills, which have no filled-button form.
//   - *-on: text on its own *-default fill only (interactive also on
//     its hover fill, the pressed/hover button state).
//   - *-text: tone text on its own *-muted fill and on any surface
//     (a tone message on a card, for example).
type ContrastPair struct {
	FG     string `json:"fg"`
	BG     string `json:"bg"`
	Intent string `json:"intent"`
}

// ContrastPairs is the full list of 34 pairs, in the same order as
// CONTRAST_PAIRS in src/lib/contrast.ts.
var ContrastPairs = []ContrastPair{
	{FG: "color-text-default", BG: "color-surface-default", Intent: "Body text on the default surface."},
	{FG: "color-text-default", BG: "color-surface-muted", Intent: "Body text on a muted surface."},
	{FG: "color-text-default", BG: "color-surface-raised", Intent: "Body text on a raised surface."},
	{FG: "color-text-default", BG: "color-success-muted", Intent: "Body text inside a muted success region."},
	{FG: "color-text-default", BG: "color-warning-muted", Intent: "Body text inside a muted warning region."},
	{FG: "color-text-default", BG: "color-danger-muted", Intent: "Body text inside a muted danger region."},
	{FG: "color-text-default", BG: "color-info-muted", Intent: "Body text inside a muted info region."},
	{FG: "color-text-muted", BG: "color-surface-default", Intent: "Secondary text on the default surface."},
	{FG: "color-text-muted", BG: "color-surface-muted", Intent: "Secondary text on a muted surface."},
	{FG: "color-text-muted", BG: "color-surface-raised", Intent: "Secondary text on a raised surface (Badge neutral)."},
	{FG: "color-text-inverse", BG: "color-interactive-default", Intent: "Inverse text on the primary fill."},
	{FG: "color-text-inverse", BG: "color-interactive-hover", Intent: "Inverse text on the hover fill."},
	{FG: "color-interactive-on", BG: "color-interactive-default", Intent: "Primary button label."},
	{FG: "color-interactive-on", BG: "color-interactive-hover", Intent: "Primary button label, hover state."},
	{FG: "color-danger-on", BG: "color-danger-default", Intent: "Danger button label."},
	{FG: "color-success-on", BG: "color-success-default", Intent: "Label on a filled success surface."},
	{FG: "color-warning-on", BG: "color-warning-default", Intent: "Label on a filled warning surface."},
	{FG: "color-info-on", BG: "color-info-default", Intent: "Label on a filled info surface."},
	{FG: "color-success-text", BG: "color-success-muted", Intent: "Success tone text (Badge/Toast)."},
	{FG: "color-success-text", BG: "color-surface-default", Intent: "Success message on a card surface."},
	{FG: "color-success-text", BG: "color-surface-muted", Intent: "Success message on a muted surface."},
	{FG: "color-success-text", BG: "color-surface-raised", Intent: "Success message on a raised surface."},
	{FG: "color-warning-text", BG: "color-warning-muted", Intent: "Warning tone text (Badge/Toast)."},
	{FG: "color-warning-text", BG: "color-surface-default", Intent: "Warning message on a card surface."},
	{FG: "color-warning-text", BG: "color-surface-muted", Intent: "Warning message on a muted surface."},
	{FG: "color-warning-text", BG: "color-surface-raised", Intent: "Warning message on a raised surface."},
	{FG: "color-danger-text", BG: "color-danger-muted", Intent: "Danger tone text (Badge/Toast)."},
	{FG: "color-danger-text", BG: "color-surface-default", Intent: "Danger message on a card surface."},
	{FG: "color-danger-text", BG: "color-surface-muted", Intent: "Danger message on a muted surface."},
	{FG: "color-danger-text", BG: "color-surface-raised", Intent: "Danger message on a raised surface."},
	{FG: "color-info-text", BG: "color-info-muted", Intent: "Info tone text (Badge/Toast)."},
	{FG: "color-info-text", BG: "color-surface-default", Intent: "Info message on a card surface."},
	{FG: "color-info-text", BG: "color-surface-muted", Intent: "Info message on a muted surface."},
	{FG: "color-info-text", BG: "color-surface-raised", Intent: "Info message on a raised surface."},
}

// ContrastRow is one pair with its computed ratio per theme,
// rounded to 4 decimal places like the canonical fixture, plus the
// per-theme AA verdict.
type ContrastRow struct {
	FG       string             `json:"fg"`
	BG       string             `json:"bg"`
	Intent   string             `json:"intent"`
	Ratios   map[string]float64 `json:"ratios"`
	PassesAA map[string]bool    `json:"passesAA"`
}

// ContrastTable is the response shape of GET /api/contrast.
type ContrastTable struct {
	AAThreshold float64       `json:"aaThreshold"`
	Themes      []string      `json:"themes"`
	Pairs       []ContrastRow `json:"pairs"`
	PassCount   int           `json:"passCount"`
	TotalChecks int           `json:"totalChecks"`
}

// round4 rounds a ratio to 4 decimal places, the precision of
// data/contrast-table.json.
func round4(v float64) float64 {
	return math.Round(v*10000) / 10000
}

// ComputeContrastTable computes the ratio for every pair in every
// theme from the resolved per-theme colour maps. The input maps are
// keyed by CSS variable name without the leading "--", as produced by
// Store.ResolveAllThemeColors. A missing colour is an error: a pair
// that cannot be resolved must fail loudly, not silently report a
// ratio of 1.
func ComputeContrastTable(themes map[string]map[string]string) ([]ContrastRow, error) {
	rows := make([]ContrastRow, 0, len(ContrastPairs))
	for _, pair := range ContrastPairs {
		ratios := make(map[string]float64, len(ContrastThemes))
		passes := make(map[string]bool, len(ContrastThemes))
		for _, themeID := range ContrastThemes {
			colors, ok := themes[themeID]
			if !ok {
				return nil, fmt.Errorf("missing resolved colours for theme %q", themeID)
			}
			fg, ok := colors[pair.FG]
			if !ok {
				return nil, fmt.Errorf("missing colour %q for theme %q", pair.FG, themeID)
			}
			bg, ok := colors[pair.BG]
			if !ok {
				return nil, fmt.Errorf("missing colour %q for theme %q", pair.BG, themeID)
			}
			ratio, err := ContrastRatio(fg, bg)
			if err != nil {
				return nil, err
			}
			ratios[themeID] = round4(ratio)
			passes[themeID] = ratio >= AAThreshold
		}
		rows = append(rows, ContrastRow{
			FG:       pair.FG,
			BG:       pair.BG,
			Intent:   pair.Intent,
			Ratios:   ratios,
			PassesAA: passes,
		})
	}
	return rows, nil
}

// BuildContrastTable assembles the full GET /api/contrast response
// from the store: resolve the three themes, compute the table, and
// count the passing checks (34 pairs x 3 themes = 102 checks).
func (s *Store) BuildContrastTable() (ContrastTable, error) {
	themes, err := s.ResolveAllThemeColors()
	if err != nil {
		return ContrastTable{}, err
	}
	rows, err := ComputeContrastTable(themes)
	if err != nil {
		return ContrastTable{}, err
	}
	pass := 0
	for _, row := range rows {
		for _, themeID := range ContrastThemes {
			if row.PassesAA[themeID] {
				pass++
			}
		}
	}
	return ContrastTable{
		AAThreshold: AAThreshold,
		Themes:      append([]string(nil), ContrastThemes...),
		Pairs:       rows,
		PassCount:   pass,
		TotalChecks: len(rows) * len(ContrastThemes),
	}, nil
}
