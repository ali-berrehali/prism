package main

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// Adoption analytics — pure functions over the real token data and
// the real source tree. This is a genuine port of src/lib/analytics.ts
// and src/lib/analytics-data.ts: every headline number on the
// /analytics page (and in this server's GET /api/analytics) comes from
// here, computed from a map of source-file contents, so the result is
// deterministic and reproducible from the repo state.
//
// Token adoption: a semantic token counts as used when some source
// file references it — either as its CSS variable (--color-...) or as
// one of the Tailwind utilities the token maps to in globals.css
// (bg-surface, text-ink, border-line, bg-brand, ...). The @theme
// mapping block itself is excluded: it lists every token by
// construction and would make adoption trivially 100%. The stem is
// derived from the token path: the trailing "default" is dropped, and
// the root segment is aliased to the utility name (surface -> surface,
// text -> ink, border -> line, interactive -> brand). Dimension and
// primitive tokens are not adoption-tracked: components reference
// semantic tokens only.
//
// Component usage: JSX usages (<Button, <Table, ...) counted across
// the same file map. Toast has no JSX tag of its own — it is used via
// <ToastProvider> and the useToast() hook, so both are counted.

// SourceFileMap maps a repo-relative path (src/...) to file contents.
type SourceFileMap map[string]string

// TokenAdoptionRow is one semantic token and whether any source file
// references it.
type TokenAdoptionRow struct {
	Path string `json:"path"`
	Used bool   `json:"used"`
}

// TokenAdoption is the adoption summary: one row per semantic token,
// the used/total counts, and the rounded percentage.
type TokenAdoption struct {
	Rows      []TokenAdoptionRow `json:"rows"`
	UsedCount int                `json:"usedCount"`
	Total     int                `json:"total"`
	Percent   int                `json:"percent"`
}

// ComponentUsageRow is one tracked component and its JSX usage count.
type ComponentUsageRow struct {
	Name  string `json:"name"`
	Count int    `json:"count"`
}

// ThemeCoverageRow is one theme and how many of the semantic tokens
// it overrides, with the rounded percentage.
type ThemeCoverageRow struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Overrides int    `json:"overrides"`
	Total     int    `json:"total"`
	Percent   int    `json:"percent"`
}

// AnalyticsReport is the response shape of GET /api/analytics and the
// same shape as the AnalyticsReport type in analytics-data.ts.
type AnalyticsReport struct {
	Adoption        TokenAdoption       `json:"adoption"`
	Usage           []ComponentUsageRow `json:"usage"`
	Coverage        []ThemeCoverageRow  `json:"coverage"`
	ComponentsInUse int                 `json:"componentsInUse"`
	ComponentTotal  int                 `json:"componentTotal"`
	ThemeCount      int                 `json:"themeCount"`
}

// TrackedComponents is the library's 10 components, in the order the
// analytics page lists them.
var TrackedComponents = []string{
	"Button",
	"Badge",
	"Card",
	"Input",
	"Select",
	"Table",
	"Modal",
	"Toast",
	"Tabs",
	"Progress",
}

// rootAlias maps a semantic group to its Tailwind utility stem.
var rootAlias = map[string]string{
	"surface":     "surface",
	"text":        "ink",
	"border":      "line",
	"interactive": "brand",
	"success":     "success",
	"warning":     "warning",
	"danger":      "danger",
	"info":        "info",
}

// TokenUtilityStem derives the Tailwind utility stem for a semantic
// colour token, for example color.surface.default -> "surface",
// color.text.muted -> "ink-muted", color.interactive.on -> "brand-on",
// color.success.text -> "success-text".
func TokenUtilityStem(path string) string {
	segments := strings.Split(path, ".")
	if len(segments) < 2 {
		return ""
	}
	segments = segments[1:] // drop the "color" root
	if len(segments) == 0 {
		return ""
	}
	last := segments[len(segments)-1]
	meaningful := segments
	if last == "default" {
		meaningful = segments[:len(segments)-1]
	}
	if len(meaningful) == 0 {
		return ""
	}
	root := meaningful[0]
	aliased, ok := rootAlias[root]
	if !ok {
		aliased = root
	}
	parts := append([]string{aliased}, meaningful[1:]...)
	return strings.Join(parts, "-")
}

// TokenCSSVariable returns the CSS variable name for a token path,
// for example --color-surface-default.
func TokenCSSVariable(path string) string {
	return "--" + strings.ReplaceAll(path, ".", "-")
}

// TokenSearchTerms returns the search terms for one token: its CSS
// variable and its utility stem.
func TokenSearchTerms(path string) []string {
	return []string{TokenCSSVariable(path), TokenUtilityStem(path)}
}

// utilityPrefixes are the Tailwind utility prefixes a token stem can
// appear under (bg-surface, text-ink, border-line, ring-brand, ...).
var utilityPrefixes = []string{
	"bg", "text", "border", "ring", "outline", "divide", "decoration",
	"accent", "caret", "fill", "stroke", "from", "via", "to", "shadow",
}

// IsTokenUsed reports whether the combined source text references the
// token, either as its CSS variable or as a Tailwind utility built
// from its stem. The utility match requires a non-word character
// before the prefix (so "hover:bg-brand" matches) and rejects a
// longer stem after it (so "bg-surface" does not match
// "bg-surface-muted"). Go's regexp engine (RE2) has no lookahead,
// so the TypeScript lookaheads are rewritten as consuming
// alternatives — a trailing non-word character or end of text —
// which is equivalent for a boolean match.
func IsTokenUsed(path, source string) bool {
	if strings.Contains(source, TokenCSSVariable(path)) {
		return true
	}
	stem := TokenUtilityStem(path)
	if stem == "" {
		return false
	}
	pattern := `(?:^|[^A-Za-z0-9_-])(?:` + strings.Join(utilityPrefixes, "|") + `)-` +
		regexp.QuoteMeta(stem) + `(?:[^A-Za-z0-9_-]|$)`
	re, err := regexp.Compile(pattern)
	if err != nil {
		// The pattern is built from fixed prefixes and a quoted
		// stem, so it cannot fail to compile; fail closed if it
		// ever does.
		return false
	}
	return re.MatchString(source)
}

// ComputeTokenAdoption builds the adoption rows for the semantic
// tokens over a file map. The files are joined into one combined
// source, exactly as the TypeScript code does.
func ComputeTokenAdoption(semanticTokens []TokenEntry, files SourceFileMap) TokenAdoption {
	combined := combineSources(files)
	rows := make([]TokenAdoptionRow, 0, len(semanticTokens))
	used := 0
	for _, token := range semanticTokens {
		isUsed := IsTokenUsed(token.Path, combined)
		if isUsed {
			used++
		}
		rows = append(rows, TokenAdoptionRow{Path: token.Path, Used: isUsed})
	}
	total := len(rows)
	return TokenAdoption{
		Rows:      rows,
		UsedCount: used,
		Total:     total,
		Percent:   roundPercent(used, total),
	}
}

// CountComponentUsage counts JSX usages of one component name in the
// combined source. Toast has no JSX tag of its own: it is used via
// <ToastProvider> and the useToast() hook, so both are counted. The
// tag match requires whitespace, "/" or ">" (or end of text) right
// after the name, so <ButtonGroup> never counts as <Button. The
// trailing character is consumed by the match (RE2 has no lookahead),
// which is safe for counting: usages are separated by at least the
// "<" of the next tag.
func CountComponentUsage(name, source string) int {
	if name == "Toast" {
		provider := regexp.MustCompile(`<ToastProvider(?:[\s/>]|$)`).FindAllString(source, -1)
		hook := regexp.MustCompile(`useToast\(`).FindAllString(source, -1)
		return len(provider) + len(hook)
	}
	re := regexp.MustCompile(`<` + regexp.QuoteMeta(name) + `(?:[\s/>]|$)`)
	return len(re.FindAllString(source, -1))
}

// ComputeComponentUsage counts every tracked component over a file
// map. Callers may pass a custom name list; the default is the
// library's 10 components.
func ComputeComponentUsage(files SourceFileMap, names []string) []ComponentUsageRow {
	if names == nil {
		names = TrackedComponents
	}
	combined := combineSources(files)
	rows := make([]ComponentUsageRow, 0, len(names))
	for _, name := range names {
		rows = append(rows, ComponentUsageRow{Name: name, Count: CountComponentUsage(name, combined)})
	}
	return rows
}

// ComputeThemeCoverage builds the coverage rows for a list of themes
// (id, name, override count) over the semantic token total.
func ComputeThemeCoverage(semanticTotal int, themes []Theme) []ThemeCoverageRow {
	rows := make([]ThemeCoverageRow, 0, len(themes))
	for _, theme := range themes {
		rows = append(rows, ThemeCoverageRow{
			ID:        theme.ID,
			Name:      theme.Name,
			Overrides: theme.Overrides,
			Total:     semanticTotal,
			Percent:   roundPercent(theme.Overrides, semanticTotal),
		})
	}
	return rows
}

// combineSources joins every file in the map into one source string.
// The map is iterated in sorted key order so the combined text (and
// therefore any debugging output derived from it) is deterministic.
func combineSources(files SourceFileMap) string {
	keys := make([]string, 0, len(files))
	for k := range files {
		keys = append(keys, k)
	}
	// Sorting keeps the join deterministic across runs.
	sort.Strings(keys)
	var b strings.Builder
	for _, k := range keys {
		b.WriteString(files[k])
		b.WriteString("\n")
	}
	return b.String()
}

// StripThemeBlocks removes "@theme { ... }" blocks from a CSS file.
// The @theme block in globals.css declares the token-to-utility
// mapping: it references every semantic token by construction, so
// counting it as usage would make adoption trivially 100%. What
// remains (the base layer, real var() references) is genuine usage.
// The scan is brace-depth aware, so nested rules inside the block
// are removed with it.
func StripThemeBlocks(css string) string {
	out := css
	for {
		at := strings.Index(out, "@theme")
		if at == -1 {
			break
		}
		open := strings.Index(out[at:], "{")
		if open == -1 {
			break
		}
		open += at
		depth := 0
		close := -1
		for i := open; i < len(out); i++ {
			switch out[i] {
			case '{':
				depth++
			case '}':
				depth--
				if depth == 0 {
					close = i
					break
				}
			}
			if close != -1 {
				break
			}
		}
		if close == -1 {
			break
		}
		out = out[:at] + out[close+1:]
	}
	return out
}

// sourceFileExcluded reports whether a file name must be left out of
// the analytics scan: stories, tests, and the generated tokens.css
// (generated output is not usage).
func sourceFileExcluded(name string) bool {
	if strings.HasSuffix(name, ".stories.tsx") {
		return true
	}
	if strings.HasSuffix(name, ".test.tsx") || strings.HasSuffix(name, ".test.ts") {
		return true
	}
	if name == "tokens.css" {
		return true
	}
	return false
}

// LoadSourceFiles reads the real source tree into a file map. Only
// hand-written sources count: .tsx/.ts/.css under src/, excluding
// stories, tests, __tests__ directories, and the generated
// tokens.css. Paths are repo-relative (src/...) for stable output.
// CSS files have their @theme blocks stripped on load.
func LoadSourceFiles(root string) (SourceFileMap, error) {
	srcDir := filepath.Join(root, "src")
	out := SourceFileMap{}
	err := filepath.WalkDir(srcDir, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if d.Name() == "__tests__" {
				return filepath.SkipDir
			}
			return nil
		}
		name := d.Name()
		ext := filepath.Ext(name)
		if ext != ".tsx" && ext != ".ts" && ext != ".css" {
			return nil
		}
		if sourceFileExcluded(name) {
			return nil
		}
		content, err := os.ReadFile(path)
		if err != nil {
			return fmt.Errorf("read source file %s: %w", path, err)
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		text := string(content)
		if ext == ".css" {
			text = StripThemeBlocks(text)
		}
		out[filepath.ToSlash(rel)] = text
		return nil
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// BuildAnalyticsCSV renders exactly the rows the analytics page
// summarises: one row per semantic token (used/unused) and one per
// component (usage count). The header is
// "section,token_or_component,used_or_count", and the output ends
// with a trailing newline, matching buildAnalyticsCsv in
// analytics.ts.
func BuildAnalyticsCSV(adoption TokenAdoption, usage []ComponentUsageRow) string {
	var b strings.Builder
	b.WriteString("section,token_or_component,used_or_count\n")
	for _, row := range adoption.Rows {
		used := "unused"
		if row.Used {
			used = "used"
		}
		fmt.Fprintf(&b, "token adoption,%s,%s\n", row.Path, used)
	}
	for _, row := range usage {
		fmt.Fprintf(&b, "component usage,%s,%d\n", row.Name, row.Count)
	}
	return b.String()
}

// GetAnalytics wires the real token data to the real source tree and
// returns the full report: token adoption over the 27 semantic colour
// tokens, usage counts for the 10 components, and coverage for all
// five themes (light 0 overrides, dark, sunset, ocean, forest).
func (s *Store) GetAnalytics() (AnalyticsReport, error) {
	files, err := LoadSourceFiles(s.Root)
	if err != nil {
		return AnalyticsReport{}, err
	}
	adoption := ComputeTokenAdoption(s.SemanticColors, files)
	usage := ComputeComponentUsage(files, nil)
	coverage := ComputeThemeCoverage(len(s.SemanticColors), s.Themes())
	inUse := 0
	for _, row := range usage {
		if row.Count > 0 {
			inUse++
		}
	}
	return AnalyticsReport{
		Adoption:        adoption,
		Usage:           usage,
		Coverage:        coverage,
		ComponentsInUse: inUse,
		ComponentTotal:  len(usage),
		ThemeCount:      len(coverage),
	}, nil
}
