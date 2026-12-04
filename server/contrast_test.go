package main

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"testing"
)

func TestLuminance(t *testing.T) {
	cases := []struct {
		hex  string
		want float64
	}{
		{"#000000", 0},
		{"#ffffff", 1},
		// Pure red: 0.2126 * 1.
		{"#ff0000", 0.2126},
		// Pure green: 0.7152 * 1.
		{"#00ff00", 0.7152},
		// Pure blue: 0.0722 * 1.
		{"#0000ff", 0.0722},
	}
	for _, tc := range cases {
		got, err := Luminance(tc.hex)
		if err != nil {
			t.Errorf("Luminance(%q): unexpected error %v", tc.hex, err)
			continue
		}
		if math.Abs(got-tc.want) > 0.0001 {
			t.Errorf("Luminance(%q): got %.4f, want %.4f", tc.hex, got, tc.want)
		}
	}
}

func TestLuminanceInvalid(t *testing.T) {
	for _, bad := range []string{"#fff", "#gggggg", "red", "#12345", ""} {
		if _, err := Luminance(bad); err == nil {
			t.Errorf("Luminance(%q): expected an error, got nil", bad)
		}
	}
}

func TestContrastRatio(t *testing.T) {
	// Black on white is the maximum possible ratio, 21:1.
	ratio, err := ContrastRatio("#000000", "#ffffff")
	if err != nil {
		t.Fatalf("ContrastRatio: %v", err)
	}
	if math.Abs(ratio-21) > 0.0001 {
		t.Errorf("black on white: got %.4f, want 21", ratio)
	}
	// The ratio is symmetric: swapping fg and bg changes nothing.
	swapped, _ := ContrastRatio("#ffffff", "#000000")
	if math.Abs(ratio-swapped) > 0.0001 {
		t.Errorf("ratio not symmetric: %.4f vs %.4f", ratio, swapped)
	}
	// Identical colours give 1:1.
	same, err := ContrastRatio("#64748b", "#64748b")
	if err != nil {
		t.Fatalf("ContrastRatio: %v", err)
	}
	if math.Abs(same-1) > 0.0001 {
		t.Errorf("same colour: got %.4f, want 1", same)
	}
	// A known mid-range pair, computed by hand from the WCAG
	// formula: #0f172a on #ffffff is about 17.85:1 (the fixture's
	// first row for the light theme).
	body, err := ContrastRatio("#0f172a", "#ffffff")
	if err != nil {
		t.Fatalf("ContrastRatio: %v", err)
	}
	if math.Abs(body-17.8525) > 0.01 {
		t.Errorf("body text on white: got %.4f, want about 17.8525", body)
	}
}

func TestContrastPairsCount(t *testing.T) {
	if len(ContrastPairs) != 34 {
		t.Errorf("ContrastPairs: got %d, want 34", len(ContrastPairs))
	}
	// Every pair references a semantic colour key on both sides.
	for i, pair := range ContrastPairs {
		if pair.FG == "" || pair.BG == "" || pair.Intent == "" {
			t.Errorf("ContrastPairs[%d]: empty field in %+v", i, pair)
		}
	}
}

func TestComputeContrastTable(t *testing.T) {
	store := loadTestStore(t)
	themes, err := store.ResolveAllThemeColors()
	if err != nil {
		t.Fatalf("ResolveAllThemeColors: %v", err)
	}
	rows, err := ComputeContrastTable(themes)
	if err != nil {
		t.Fatalf("ComputeContrastTable: %v", err)
	}
	if len(rows) != 34 {
		t.Fatalf("rows: got %d, want 34", len(rows))
	}
	// The first pair is body text on the default surface; its light
	// ratio is the fixture's 17.8525.
	if rows[0].Ratios["light"] != 17.8525 {
		t.Errorf("first pair light ratio: got %v, want 17.8525", rows[0].Ratios["light"])
	}
	// Every check passes AA in the current token set (102 checks),
	// which is the Phase 3 headline figure.
	passing := 0
	for _, row := range rows {
		for _, themeID := range ContrastThemes {
			if row.PassesAA[themeID] {
				passing++
			}
			if row.Ratios[themeID] < AAThreshold {
				t.Errorf("pair %s on %s (%s): ratio %.4f below AA %.1f",
					row.FG, row.BG, themeID, row.Ratios[themeID], AAThreshold)
			}
		}
	}
	if passing != 102 {
		t.Errorf("passing checks: got %d, want 102", passing)
	}
}

func TestComputeContrastTableMissingColour(t *testing.T) {
	themes := map[string]map[string]string{
		"light":  {"color-text-default": "#0f172a"},
		"dark":   {"color-text-default": "#f8fafc"},
		"sunset": {"color-text-default": "#431407"},
	}
	if _, err := ComputeContrastTable(themes); err == nil {
		t.Error("ComputeContrastTable with missing background colours: expected an error, got nil")
	}
}

func TestComputeContrastTableMissingTheme(t *testing.T) {
	themes := map[string]map[string]string{
		"light": {"color-text-default": "#0f172a", "color-surface-default": "#ffffff"},
	}
	if _, err := ComputeContrastTable(themes); err == nil {
		t.Error("ComputeContrastTable with missing themes: expected an error, got nil")
	}
}

// contrastFixture mirrors data/contrast-table.json: 34 pairs with
// ratios to 4 decimal places per theme and the AA threshold.
type contrastFixture struct {
	Pairs []struct {
		FG     string             `json:"fg"`
		BG     string             `json:"bg"`
		Intent string             `json:"intent"`
		Ratios map[string]float64 `json:"ratios"`
	} `json:"pairs"`
	AAThreshold float64 `json:"aaThreshold"`
}

func TestContrastAgreesWithFixture(t *testing.T) {
	// The canonical fixture (data/contrast-table.json) is the
	// expected value: the server's table must agree with it within
	// 0.01 on every pair and theme, and pair-for-pair in order.
	store := loadTestStore(t)
	raw, err := os.ReadFile(filepath.Join(repoRoot(t), "data", "contrast-table.json"))
	if err != nil {
		t.Fatalf("read contrast fixture: %v", err)
	}
	var fixture contrastFixture
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatalf("parse contrast fixture: %v", err)
	}
	if fixture.AAThreshold != 4.5 {
		t.Errorf("fixture AA threshold: got %v, want 4.5", fixture.AAThreshold)
	}
	if len(fixture.Pairs) != 34 {
		t.Fatalf("fixture pairs: got %d, want 34", len(fixture.Pairs))
	}
	table, err := store.BuildContrastTable()
	if err != nil {
		t.Fatalf("BuildContrastTable: %v", err)
	}
	if len(table.Pairs) != len(fixture.Pairs) {
		t.Fatalf("computed pairs: got %d, want %d", len(table.Pairs), len(fixture.Pairs))
	}
	if table.PassCount != 102 || table.TotalChecks != 102 {
		t.Errorf("pass count: got %d/%d, want 102/102", table.PassCount, table.TotalChecks)
	}
	for i, want := range fixture.Pairs {
		got := table.Pairs[i]
		if got.FG != want.FG || got.BG != want.BG || got.Intent != want.Intent {
			t.Errorf("pair %d: got %s on %s %q, want %s on %s %q",
				i, got.FG, got.BG, got.Intent, want.FG, want.BG, want.Intent)
			continue
		}
		for _, themeID := range ContrastThemes {
			diff := math.Abs(got.Ratios[themeID] - want.Ratios[themeID])
			if diff > 0.01 {
				t.Errorf("pair %d (%s on %s, %s): got %.4f, want %.4f (diff %.4f)",
					i, got.FG, got.BG, themeID, got.Ratios[themeID], want.Ratios[themeID], diff)
			}
		}
	}
}
