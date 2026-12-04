package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

// repoRoot walks up from the test working directory until it finds a
// directory holding tokens/ and src/, which is the repository root.
// go test runs in the package directory (server/), so the root is its
// parent, but the walk keeps the tests working from any depth.
func repoRoot(t *testing.T) string {
	t.Helper()
	dir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, "tokens")); err == nil {
			if _, err := os.Stat(filepath.Join(dir, "src")); err == nil {
				return dir
			}
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			t.Fatal("could not find repository root (no tokens/ + src/ above the test directory)")
		}
		dir = parent
	}
}

func loadTestStore(t *testing.T) *Store {
	t.Helper()
	store, err := LoadStore(repoRoot(t))
	if err != nil {
		t.Fatalf("LoadStore: %v", err)
	}
	return store
}

func TestLoadStoreCounts(t *testing.T) {
	store := loadTestStore(t)
	// Counts from the real DTCG sources, matching src/lib/tokens.ts:
	// 47 primitive colours, 35 dimensions, 27 semantic colours, and
	// 19 dark, 11 sunset, 14 ocean, 14 forest overrides.
	if got := len(store.PrimitiveColors); got != 47 {
		t.Errorf("primitive colours: got %d, want 47", got)
	}
	if got := len(store.Dimensions); got != 35 {
		t.Errorf("dimensions: got %d, want 35", got)
	}
	if got := len(store.SemanticColors); got != 27 {
		t.Errorf("semantic colours: got %d, want 27", got)
	}
	if got := len(store.DarkOverrides); got != 19 {
		t.Errorf("dark overrides: got %d, want 19", got)
	}
	if got := len(store.SunsetOverrides); got != 11 {
		t.Errorf("sunset overrides: got %d, want 11", got)
	}
	if got := len(store.OceanOverrides); got != 14 {
		t.Errorf("ocean overrides: got %d, want 14", got)
	}
	if got := len(store.ForestOverrides); got != 14 {
		t.Errorf("forest overrides: got %d, want 14", got)
	}
	if got := store.TokenCount(); got != 109 {
		t.Errorf("TokenCount: got %d, want 109", got)
	}
}

func TestLoadStoreMissingRoot(t *testing.T) {
	if _, err := LoadStore(t.TempDir()); err == nil {
		t.Error("LoadStore on an empty directory: expected an error, got nil")
	}
}

func TestLoadStoreBadJSON(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "tokens", "primitives"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "tokens", "primitives", "color.json"), []byte("{not json"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadStore(root); err == nil {
		t.Error("LoadStore with broken JSON: expected an error, got nil")
	}
}

func TestResolveValue(t *testing.T) {
	store := loadTestStore(t)
	cases := []struct {
		raw  string
		want string
	}{
		// A literal passes through unchanged.
		{"#fff7ed", "#fff7ed"},
		{"24px", "24px"},
		// A reference resolves against the primitives in one step.
		{"{color.neutral.200}", "#e2e8f0"},
		{"{color.neutral.1000}", "#020617"},
		{"{color.rose.500}", "#e11d48"},
		{"{color.amber.300}", "#fcd34d"},
	}
	for _, tc := range cases {
		got, err := store.ResolveValue(tc.raw)
		if err != nil {
			t.Errorf("ResolveValue(%q): unexpected error %v", tc.raw, err)
			continue
		}
		if got != tc.want {
			t.Errorf("ResolveValue(%q): got %q, want %q", tc.raw, got, tc.want)
		}
	}
}

func TestResolveValueUnknownReference(t *testing.T) {
	store := loadTestStore(t)
	if _, err := store.ResolveValue("{color.nope.500}"); err == nil {
		t.Error("ResolveValue of an unknown reference: expected an error, got nil")
	}
}

func TestResolveValueCycle(t *testing.T) {
	// A hand-built store whose primitive points at itself must fail
	// instead of looping forever.
	store := &Store{primitives: map[string]string{"color.loop": "{color.loop}"}}
	if _, err := store.ResolveValue("{color.loop}"); err == nil {
		t.Error("ResolveValue of a reference cycle: expected an error, got nil")
	}
}

func TestAllTokens(t *testing.T) {
	store := loadTestStore(t)
	all, err := store.AllTokens()
	if err != nil {
		t.Fatalf("AllTokens: %v", err)
	}
	if len(all) != 109 {
		t.Fatalf("AllTokens: got %d rows, want 109", len(all))
	}
	byPath := map[string]ResolvedToken{}
	for _, token := range all {
		byPath[token.Path] = token
	}
	// A semantic token: raw reference plus resolved hex, group, CSS
	// variable, and utility stem.
	border, ok := byPath["color.border.default"]
	if !ok {
		t.Fatal("AllTokens: missing color.border.default")
	}
	if border.Value != "{color.neutral.200}" {
		t.Errorf("color.border.default raw: got %q, want {color.neutral.200}", border.Value)
	}
	if border.Resolved != "#e2e8f0" {
		t.Errorf("color.border.default resolved: got %q, want #e2e8f0", border.Resolved)
	}
	if border.Group != "semantic-color" {
		t.Errorf("color.border.default group: got %q, want semantic-color", border.Group)
	}
	if border.CSSVariable != "--color-border-default" {
		t.Errorf("color.border.default CSS variable: got %q", border.CSSVariable)
	}
	if border.UtilityStem != "line" {
		t.Errorf("color.border.default utility stem: got %q, want line", border.UtilityStem)
	}
	// A primitive colour resolves to itself.
	neutral := byPath["color.neutral.200"]
	if neutral.Resolved != "#e2e8f0" || neutral.Group != "primitive-color" {
		t.Errorf("color.neutral.200: got resolved %q group %q", neutral.Resolved, neutral.Group)
	}
	// A dimension with a JSON number $value formats like JavaScript's
	// String(number): 1.5 stays "1.5".
	lineHeight := byPath["font.line-height.normal"]
	if lineHeight.Value != "1.5" {
		t.Errorf("font.line-height.normal: got %q, want 1.5", lineHeight.Value)
	}
	if lineHeight.Group != "dimension" {
		t.Errorf("font.line-height.normal group: got %q, want dimension", lineHeight.Group)
	}
}

func TestFindToken(t *testing.T) {
	store := loadTestStore(t)
	token, found, err := store.FindToken("color.surface.default")
	if err != nil {
		t.Fatalf("FindToken: %v", err)
	}
	if !found {
		t.Fatal("FindToken(color.surface.default): not found")
	}
	if token.Resolved != "#ffffff" {
		t.Errorf("color.surface.default resolved: got %q, want #ffffff", token.Resolved)
	}
	if _, found, _ := store.FindToken("color.nope"); found {
		t.Error("FindToken(color.nope): expected not found")
	}
	if _, found, _ := store.FindToken(""); found {
		t.Error("FindToken(\"\"): expected not found")
	}
}

func TestThemes(t *testing.T) {
	store := loadTestStore(t)
	themes := store.Themes()
	if len(themes) != 5 {
		t.Fatalf("Themes: got %d, want 5", len(themes))
	}
	want := []Theme{
		{ID: "light", Name: "Light", Overrides: 0, Total: 27, Percent: 0},
		{ID: "dark", Name: "Dark", Overrides: 19, Total: 27, Percent: 70},
		{ID: "sunset", Name: "Sunset", Overrides: 11, Total: 27, Percent: 41},
		{ID: "ocean", Name: "Ocean", Overrides: 14, Total: 27, Percent: 52},
		{ID: "forest", Name: "Forest", Overrides: 14, Total: 27, Percent: 52},
	}
	for i, w := range want {
		if themes[i] != w {
			t.Errorf("Themes()[%d]: got %+v, want %+v", i, themes[i], w)
		}
	}
}

func TestThemeDetail(t *testing.T) {
	store := loadTestStore(t)
	detail, found, err := store.ThemeDetail("sunset")
	if err != nil {
		t.Fatalf("ThemeDetail(sunset): %v", err)
	}
	if !found {
		t.Fatal("ThemeDetail(sunset): not found")
	}
	if detail.Overrides != 11 || detail.Total != 27 || detail.Percent != 41 {
		t.Errorf("sunset detail counts: got %d/%d %d%%, want 11/27 41%%",
			detail.Overrides, detail.Total, detail.Percent)
	}
	if len(detail.Tokens) != 11 {
		t.Fatalf("sunset tokens: got %d, want 11", len(detail.Tokens))
	}
	// The sunset interactive fill references rose-500 in the
	// primitives; the resolved value must be the hex.
	for _, token := range detail.Tokens {
		if token.Path == "color.interactive.default" {
			if token.Value != "{color.rose.500}" {
				t.Errorf("sunset interactive raw: got %q", token.Value)
			}
			if token.Resolved != "#e11d48" {
				t.Errorf("sunset interactive resolved: got %q, want #e11d48", token.Resolved)
			}
		}
		if token.Group != "semantic-color" {
			t.Errorf("override %s group: got %q, want semantic-color", token.Path, token.Group)
		}
	}
	// Light has no overrides at all.
	light, found, err := store.ThemeDetail("light")
	if err != nil || !found {
		t.Fatalf("ThemeDetail(light): found=%v err=%v", found, err)
	}
	if len(light.Tokens) != 0 || light.Overrides != 0 || light.Percent != 0 {
		t.Errorf("light detail: got %+v, want zero overrides", light)
	}
	if _, found, _ := store.ThemeDetail("midnight"); found {
		t.Error("ThemeDetail(midnight): expected not found")
	}
}

func TestResolveThemeColors(t *testing.T) {
	store := loadTestStore(t)
	light, err := store.ResolveThemeColors("light")
	if err != nil {
		t.Fatalf("ResolveThemeColors(light): %v", err)
	}
	if len(light) != 27 {
		t.Errorf("light colours: got %d, want 27", len(light))
	}
	// Keys are CSS variable names without the leading "--".
	if light["color-surface-default"] != "#ffffff" {
		t.Errorf("light color-surface-default: got %q, want #ffffff", light["color-surface-default"])
	}
	if light["color-text-default"] != "#0f172a" {
		t.Errorf("light color-text-default: got %q, want #0f172a", light["color-text-default"])
	}
	dark, err := store.ResolveThemeColors("dark")
	if err != nil {
		t.Fatalf("ResolveThemeColors(dark): %v", err)
	}
	// The dark override re-skins the surface to the dark neutral.
	if dark["color-surface-default"] != "#0f172a" {
		t.Errorf("dark color-surface-default: got %q, want #0f172a", dark["color-surface-default"])
	}
	// Tokens the dark theme does not override keep the light value.
	if dark["color-success-default"] != light["color-success-default"] {
		t.Errorf("dark success-default should equal light: got %q vs %q",
			dark["color-success-default"], light["color-success-default"])
	}
	sunset, err := store.ResolveThemeColors("sunset")
	if err != nil {
		t.Fatalf("ResolveThemeColors(sunset): %v", err)
	}
	if sunset["color-surface-default"] != "#fff7ed" {
		t.Errorf("sunset color-surface-default: got %q, want #fff7ed", sunset["color-surface-default"])
	}
	if sunset["color-interactive-default"] != "#e11d48" {
		t.Errorf("sunset color-interactive-default: got %q, want #e11d48", sunset["color-interactive-default"])
	}
}

func TestResolveThemeColorsMatchesFixture(t *testing.T) {
	// data/resolved-colors.json is the canonical fixture of resolved
	// per-theme colours. The server's own resolution must reproduce
	// it exactly for light, dark, and sunset.
	store := loadTestStore(t)
	root := repoRoot(t)
	raw, err := os.ReadFile(filepath.Join(root, "data", "resolved-colors.json"))
	if err != nil {
		t.Fatalf("read resolved-colors fixture: %v", err)
	}
	var fixture map[string]map[string]string
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatalf("parse resolved-colors fixture: %v", err)
	}
	for _, themeID := range []string{"light", "dark", "sunset"} {
		got, err := store.ResolveThemeColors(themeID)
		if err != nil {
			t.Fatalf("ResolveThemeColors(%s): %v", themeID, err)
		}
		want, ok := fixture[themeID]
		if !ok {
			t.Fatalf("fixture has no theme %q", themeID)
		}
		// The fixture also carries the primitive colours
		// (color-neutral-*, ...); this check covers the semantic
		// keys, which are the ones this function produces.
		for key, wantValue := range want {
			if !isSemanticColorKey(key) {
				continue
			}
			if got[key] != wantValue {
				t.Errorf("theme %s %s: got %q, want %q (fixture)", themeID, key, got[key], wantValue)
			}
		}
		if len(got) != 27 {
			t.Errorf("theme %s: got %d semantic colours, want 27", themeID, len(got))
		}
	}
}

// isSemanticColorKey reports whether a resolved-colors key belongs to
// a semantic token rather than a primitive. Semantic keys are the
// ones whose second segment is a group name (surface, text, border,
// interactive, success, warning, danger, info); primitive keys carry
// a palette name (neutral, rose, amber, ...) and a numeric step.
func isSemanticColorKey(key string) bool {
	parts := splitDash(key)
	if len(parts) < 2 {
		return false
	}
	switch parts[1] {
	case "surface", "text", "border", "interactive", "success", "warning", "danger", "info":
		return true
	default:
		return false
	}
}

func splitDash(s string) []string {
	out := []string{}
	start := 0
	for i := 0; i < len(s); i++ {
		if s[i] == '-' {
			out = append(out, s[start:i])
			start = i + 1
		}
	}
	return append(out, s[start:])
}
