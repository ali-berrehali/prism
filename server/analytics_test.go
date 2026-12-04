package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTokenUtilityStem(t *testing.T) {
	cases := []struct {
		path string
		want string
	}{
		{"color.surface.default", "surface"},
		{"color.surface.muted", "surface-muted"},
		{"color.surface.raised", "surface-raised"},
		{"color.text.default", "ink"},
		{"color.text.muted", "ink-muted"},
		{"color.text.inverse", "ink-inverse"},
		{"color.border.default", "line"},
		{"color.border.strong", "line-strong"},
		{"color.interactive.default", "brand"},
		{"color.interactive.hover", "brand-hover"},
		{"color.interactive.on", "brand-on"},
		{"color.success.text", "success-text"},
		{"color.success.on", "success-on"},
		{"color.warning.muted", "warning-muted"},
		{"color.danger.default", "danger"},
		{"color.info.text", "info-text"},
		// No segments after the root, or a bare "default".
		{"color", ""},
		{"color.default", ""},
	}
	for _, tc := range cases {
		if got := TokenUtilityStem(tc.path); got != tc.want {
			t.Errorf("TokenUtilityStem(%q): got %q, want %q", tc.path, got, tc.want)
		}
	}
}

func TestTokenCSSVariable(t *testing.T) {
	if got := TokenCSSVariable("color.surface.default"); got != "--color-surface-default" {
		t.Errorf("TokenCSSVariable: got %q", got)
	}
	if got := TokenCSSVariable("color.text.muted"); got != "--color-text-muted" {
		t.Errorf("TokenCSSVariable: got %q", got)
	}
}

func TestIsTokenUsed(t *testing.T) {
	cases := []struct {
		name   string
		path   string
		source string
		want   bool
	}{
		{"css variable", "color.surface.default", `color: var(--color-surface-default);`, true},
		{"utility bg", "color.surface.default", `<div className="bg-surface">`, true},
		{"utility with hover variant", "color.interactive.default", `<button className="hover:bg-brand">`, true},
		{"utility text-ink-muted", "color.text.muted", `<p className="text-ink-muted">`, true},
		{"utility border-line", "color.border.default", `<div className="border border-line">`, true},
		{"utility ring-brand", "color.interactive.default", `<input className="ring-brand" />`, true},
		// A longer stem must NOT match: bg-surface must not match
		// bg-surface-muted, and bg-brand must not match bg-brand-on.
		{"longer stem rejected", "color.surface.default", `<div className="bg-surface-muted">`, false},
		{"longer stem rejected 2", "color.interactive.default", `<div className="bg-brand-on">`, false},
		// A different utility prefix with the same stem still counts.
		{"from- prefix", "color.surface.muted", `<div className="from-surface-muted">`, true},
		// Plain prose mentioning the stem without a utility prefix
		// does not count.
		{"bare word", "color.surface.default", `the surface is nice`, false},
		// The stem as part of a longer word does not count.
		{"word boundary", "color.surface.default", `className="mybg-surface"`, false},
		{"unused token", "color.success.on", `<div className="bg-surface">`, false},
		{"empty source", "color.surface.default", ``, false},
	}
	for _, tc := range cases {
		if got := IsTokenUsed(tc.path, tc.source); got != tc.want {
			t.Errorf("IsTokenUsed %s (%s in %q): got %v, want %v", tc.name, tc.path, tc.source, got, tc.want)
		}
	}
}

func TestCountComponentUsage(t *testing.T) {
	source := `
		<Button>Save</Button>
		<Button variant="ghost" />
		<Card>
			<Badge tone="success">New</Badge>
		</Card>
		<ButtonGroup>
		<ToastProvider>
		<ToastProvider />
		const { toast } = useToast();
		useToast();
		<Table />
	`
	// <ButtonGroup> must not count as <Button: the lookahead
	// requires whitespace, "/" or ">" right after the name.
	if got := CountComponentUsage("Button", source); got != 2 {
		t.Errorf("Button: got %d, want 2", got)
	}
	if got := CountComponentUsage("Card", source); got != 1 {
		t.Errorf("Card: got %d, want 1", got)
	}
	if got := CountComponentUsage("Badge", source); got != 1 {
		t.Errorf("Badge: got %d, want 1", got)
	}
	if got := CountComponentUsage("Table", source); got != 1 {
		t.Errorf("Table: got %d, want 1", got)
	}
	if got := CountComponentUsage("Modal", source); got != 0 {
		t.Errorf("Modal: got %d, want 0", got)
	}
	// Toast is the special case: 2 <ToastProvider> + 2 useToast().
	if got := CountComponentUsage("Toast", source); got != 4 {
		t.Errorf("Toast: got %d, want 4 (2 providers + 2 hooks)", got)
	}
	// A self-closing tag and a tag followed by a newline both count.
	if got := CountComponentUsage("Select", "<Select\n  value={v}>"); got != 1 {
		t.Errorf("Select with newline: got %d, want 1", got)
	}
	// The word in prose or in a closing tag does not count.
	if got := CountComponentUsage("Button", "use the Button component </Button>"); got != 0 {
		t.Errorf("Button in prose: got %d, want 0", got)
	}
}

func TestComputeTokenAdoptionFixture(t *testing.T) {
	// Hand-computed fixture: four semantic tokens, two files.
	//   a.tsx references bg-surface and text-ink-muted, so
	//     surface.default and text.muted are used.
	//   b.ts references the interactive CSS variable, so
	//     interactive.default is used.
	//   success.on is referenced nowhere, so it is unused.
	// Expected: 3 used of 4, 75%.
	tokens := []TokenEntry{
		{Path: "color.surface.default", Type: "color", Value: "{color.neutral.0}"},
		{Path: "color.text.muted", Type: "color", Value: "{color.neutral.500}"},
		{Path: "color.interactive.default", Type: "color", Value: "{color.sky.500}"},
		{Path: "color.success.on", Type: "color", Value: "{color.neutral.0}"},
	}
	files := SourceFileMap{
		"src/a.tsx": `<div className="bg-surface text-ink-muted">hello</div>`,
		"src/b.ts":  `const c = "var(--color-interactive-default)";`,
	}
	adoption := ComputeTokenAdoption(tokens, files)
	if adoption.Total != 4 || adoption.UsedCount != 3 || adoption.Percent != 75 {
		t.Errorf("adoption: got %d/%d %d%%, want 3/4 75%%", adoption.UsedCount, adoption.Total, adoption.Percent)
	}
	wantUsed := map[string]bool{
		"color.surface.default":     true,
		"color.text.muted":          true,
		"color.interactive.default": true,
		"color.success.on":          false,
	}
	for _, row := range adoption.Rows {
		if row.Used != wantUsed[row.Path] {
			t.Errorf("row %s: got used=%v, want %v", row.Path, row.Used, wantUsed[row.Path])
		}
	}
	// An empty file map uses nothing.
	empty := ComputeTokenAdoption(tokens, SourceFileMap{})
	if empty.UsedCount != 0 || empty.Percent != 0 {
		t.Errorf("empty files: got %d/%d %d%%, want 0/4 0%%", empty.UsedCount, empty.Total, empty.Percent)
	}
	// No tokens at all is 0% rather than a division by zero.
	none := ComputeTokenAdoption(nil, files)
	if none.Total != 0 || none.Percent != 0 {
		t.Errorf("no tokens: got %+v, want 0 total 0%%", none)
	}
}

func TestComputeComponentUsageFixture(t *testing.T) {
	files := SourceFileMap{
		"src/a.tsx": `<Button /><Button>Go</Button><Card /><ToastProvider>`,
		"src/b.tsx": `const t = useToast(); <Badge /><Badge />`,
	}
	usage := ComputeComponentUsage(files, nil)
	byName := map[string]int{}
	for _, row := range usage {
		byName[row.Name] = row.Count
	}
	if len(usage) != 10 {
		t.Fatalf("usage rows: got %d, want 10", len(usage))
	}
	want := map[string]int{
		"Button": 2, "Badge": 2, "Card": 1, "Toast": 2,
		"Input": 0, "Select": 0, "Table": 0, "Modal": 0, "Tabs": 0, "Progress": 0,
	}
	for name, count := range want {
		if byName[name] != count {
			t.Errorf("%s: got %d, want %d", name, byName[name], count)
		}
	}
}

func TestComputeThemeCoverage(t *testing.T) {
	themes := []Theme{
		{ID: "light", Name: "Light", Overrides: 0},
		{ID: "dark", Name: "Dark", Overrides: 19},
		{ID: "ocean", Name: "Ocean", Overrides: 14},
	}
	rows := ComputeThemeCoverage(27, themes)
	if len(rows) != 3 {
		t.Fatalf("coverage rows: got %d, want 3", len(rows))
	}
	if rows[0].Percent != 0 || rows[1].Percent != 70 || rows[2].Percent != 52 {
		t.Errorf("coverage percents: got %d/%d/%d, want 0/70/52",
			rows[0].Percent, rows[1].Percent, rows[2].Percent)
	}
	if rows[1].Total != 27 {
		t.Errorf("coverage total: got %d, want 27", rows[1].Total)
	}
	// Zero total is 0%, not a panic.
	zero := ComputeThemeCoverage(0, themes)
	if zero[1].Percent != 0 {
		t.Errorf("zero total: got %d%%, want 0%%", zero[1].Percent)
	}
}

func TestStripThemeBlocks(t *testing.T) {
	css := `@import "tailwindcss";
@theme {
  --color-surface: #ffffff;
  --color-brand: #0284c7;
  .nested { color: red; }
}
@layer base {
  body { color: var(--color-text-default); }
}
@theme inline {
  --color-x: #000;
}
p { margin: 0; }
`
	stripped := StripThemeBlocks(css)
	if strings.Contains(stripped, "--color-surface") || strings.Contains(stripped, "--color-brand") {
		t.Errorf("@theme contents survived stripping:\n%s", stripped)
	}
	if strings.Contains(stripped, ".nested") {
		t.Errorf("nested rule inside @theme survived stripping:\n%s", stripped)
	}
	if !strings.Contains(stripped, "var(--color-text-default)") {
		t.Errorf("genuine usage outside @theme was removed:\n%s", stripped)
	}
	if !strings.Contains(stripped, "p { margin: 0; }") {
		t.Errorf("rule after the @theme blocks was removed:\n%s", stripped)
	}
	if !strings.Contains(stripped, "@layer base") {
		t.Errorf("non-@theme at-rule was removed:\n%s", stripped)
	}
	// No @theme block at all: unchanged.
	plain := "body { color: red; }"
	if got := StripThemeBlocks(plain); got != plain {
		t.Errorf("plain CSS changed: got %q", got)
	}
	// An unterminated @theme block leaves the input unchanged
	// rather than deleting the rest of the file.
	broken := "@theme { --color-x: red;"
	if got := StripThemeBlocks(broken); got != broken {
		t.Errorf("unterminated @theme changed the input: got %q", got)
	}
}

func TestLoadSourceFilesFixtureTree(t *testing.T) {
	// A hand-built file tree with hand-computed expectations.
	// surface.default is referenced ONLY where it must not count:
	// inside an @theme block, in a story, in tokens.css, and in a
	// __tests__ file. text.default is referenced in a real component
	// file. Expected adoption: text used, surface unused, 1 of 2.
	root := t.TempDir()
	src := filepath.Join(root, "src")
	write := func(rel, content string) {
		t.Helper()
		full := filepath.Join(src, rel)
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("components/Real.tsx", `<p className="text-ink">body</p>`)
	write("globals.css", "@theme {\n  --color-surface-default: #fff;\n}\nbody { color: var(--color-surface-default); }\n")
	write("components/Real.stories.tsx", `<div className="bg-surface" />`)
	write("tokens.css", `.x { background: var(--color-surface-default); }`)
	write("__tests__/real.test.ts", `const s = "bg-surface";`)
	write("notes.md", `bg-surface`)
	write("lib/util.ts", `export const x = 1;`)

	files, err := LoadSourceFiles(root)
	if err != nil {
		t.Fatalf("LoadSourceFiles: %v", err)
	}
	// Only the three hand-written sources survive: Real.tsx,
	// globals.css (with its @theme block stripped), and lib/util.ts.
	// The story, the generated tokens.css, the test, and the
	// markdown file do not.
	if len(files) != 3 {
		t.Fatalf("files: got %d (%v), want 3", len(files), keysOf(files))
	}
	if _, ok := files["src/components/Real.tsx"]; !ok {
		t.Errorf("Real.tsx missing from file map: %v", keysOf(files))
	}
	css, ok := files["src/globals.css"]
	if !ok {
		t.Fatalf("globals.css missing from file map: %v", keysOf(files))
	}
	if strings.Contains(css, "@theme") || strings.Contains(css, "--color-surface-default: #fff") {
		t.Errorf("@theme block was not stripped from globals.css: %q", css)
	}
	if !strings.Contains(css, "var(--color-surface-default)") {
		t.Errorf("genuine var() usage in globals.css was lost: %q", css)
	}

	tokens := []TokenEntry{
		{Path: "color.surface.default", Type: "color", Value: "#ffffff"},
		{Path: "color.text.default", Type: "color", Value: "#0f172a"},
	}
	adoption := ComputeTokenAdoption(tokens, files)
	if adoption.UsedCount != 2 || adoption.Percent != 100 {
		// Both tokens ARE used here: surface via the genuine var()
		// reference outside the @theme block, text via text-ink.
		t.Errorf("adoption: got %d/%d %d%%, want 2/2 100%%", adoption.UsedCount, adoption.Total, adoption.Percent)
	}

	// A second tree where the surface reference lives ONLY inside
	// the @theme block: adoption must then be 0 of 1.
	root2 := t.TempDir()
	src2 := filepath.Join(root2, "src")
	if err := os.MkdirAll(src2, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(src2, "globals.css"),
		[]byte("@theme {\n  --color-surface-default: #fff;\n}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	files2, err := LoadSourceFiles(root2)
	if err != nil {
		t.Fatalf("LoadSourceFiles (tree 2): %v", err)
	}
	adoption2 := ComputeTokenAdoption(tokens[:1], files2)
	if adoption2.UsedCount != 0 || adoption2.Percent != 0 {
		t.Errorf("theme-only reference: got %d/%d %d%%, want 0/1 0%%",
			adoption2.UsedCount, adoption2.Total, adoption2.Percent)
	}
}

func keysOf(m SourceFileMap) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	return keys
}

func TestLoadSourceFilesMissingSrc(t *testing.T) {
	if _, err := LoadSourceFiles(t.TempDir()); err == nil {
		t.Error("LoadSourceFiles on a root without src/: expected an error, got nil")
	}
}

func TestBuildAnalyticsCSV(t *testing.T) {
	adoption := TokenAdoption{
		Rows: []TokenAdoptionRow{
			{Path: "color.surface.default", Used: true},
			{Path: "color.success.on", Used: false},
		},
		UsedCount: 1,
		Total:     2,
		Percent:   50,
	}
	usage := []ComponentUsageRow{
		{Name: "Button", Count: 3},
		{Name: "Toast", Count: 0},
	}
	got := BuildAnalyticsCSV(adoption, usage)
	want := "section,token_or_component,used_or_count\n" +
		"token adoption,color.surface.default,used\n" +
		"token adoption,color.success.on,unused\n" +
		"component usage,Button,3\n" +
		"component usage,Toast,0\n"
	if got != want {
		t.Errorf("CSV:\n got: %q\nwant: %q", got, want)
	}
}

func TestGetAnalyticsRealRepo(t *testing.T) {
	// The verified figures, recomputed from the real repo:
	// adoption 85% (23 of 27), component usage 184 total across all
	// 10 components (Phase 4 was 182; the Phase 5 token-search
	// feature added one <Input> and one <Badge> to src/),
	// coverage dark 70 / ocean 52 / forest 52 / sunset 41 / light 0.
	store := loadTestStore(t)
	report, err := store.GetAnalytics()
	if err != nil {
		t.Fatalf("GetAnalytics: %v", err)
	}
	if report.Adoption.UsedCount != 23 || report.Adoption.Total != 27 || report.Adoption.Percent != 85 {
		t.Errorf("adoption: got %d/%d %d%%, want 23/27 85%%",
			report.Adoption.UsedCount, report.Adoption.Total, report.Adoption.Percent)
	}
	if len(report.Adoption.Rows) != 27 {
		t.Errorf("adoption rows: got %d, want 27", len(report.Adoption.Rows))
	}
	unused := []string{}
	for _, row := range report.Adoption.Rows {
		if !row.Used {
			unused = append(unused, row.Path)
		}
	}
	wantUnused := map[string]bool{
		"color.success.on":   true,
		"color.warning.on":   true,
		"color.info.on":      true,
		"color.text.inverse": true,
	}
	if len(unused) != 4 {
		t.Errorf("unused tokens: got %v, want the 4 known unused", unused)
	}
	for _, path := range unused {
		if !wantUnused[path] {
			t.Errorf("unexpected unused token: %s", path)
		}
	}
	total := 0
	byName := map[string]int{}
	for _, row := range report.Usage {
		total += row.Count
		byName[row.Name] = row.Count
	}
	if total != 184 {
		t.Errorf("component usage total: got %d, want 184", total)
	}
	wantUsage := map[string]int{
		"Button": 51, "Card": 45, "Badge": 23, "Toast": 15, "Input": 14,
		"Progress": 9, "Table": 8, "Select": 7, "Modal": 6, "Tabs": 6,
	}
	for name, count := range wantUsage {
		if byName[name] != count {
			t.Errorf("usage %s: got %d, want %d", name, byName[name], count)
		}
	}
	if report.ComponentsInUse != 10 || report.ComponentTotal != 10 {
		t.Errorf("components in use: got %d/%d, want 10/10", report.ComponentsInUse, report.ComponentTotal)
	}
	if report.ThemeCount != 5 || len(report.Coverage) != 5 {
		t.Errorf("theme count: got %d, want 5", report.ThemeCount)
	}
	wantCoverage := map[string]int{"light": 0, "dark": 70, "sunset": 41, "ocean": 52, "forest": 52}
	for _, row := range report.Coverage {
		if row.Percent != wantCoverage[row.ID] {
			t.Errorf("coverage %s: got %d%%, want %d%%", row.ID, row.Percent, wantCoverage[row.ID])
		}
	}
}
