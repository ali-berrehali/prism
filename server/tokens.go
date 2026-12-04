package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

// TokenEntry is one flattened DTCG token: its dotted path, its declared
// $type, and its raw $value exactly as written in the JSON source. A
// colour value may be a literal hex colour or a {path} reference to a
// primitive token; dimensions are literal values such as "24px" or 1.5.
type TokenEntry struct {
	Path  string `json:"path"`
	Type  string `json:"type"`
	Value string `json:"value"`
}

// ResolvedToken is a TokenEntry plus the value after {reference}
// resolution, the token group it came from, and the derived names the
// web app uses: the CSS variable (--color-surface-default) and, for
// semantic colour tokens, the Tailwind utility stem (surface).
type ResolvedToken struct {
	Path        string `json:"path"`
	Type        string `json:"type"`
	Value       string `json:"value"`
	Resolved    string `json:"resolvedValue"`
	Group       string `json:"group"`
	CSSVariable string `json:"cssVariable"`
	UtilityStem string `json:"utilityStem,omitempty"`
}

// Theme describes one of the five themes the system ships: light is the
// base semantic set, the other four are override sets layered on top
// of it. Overrides counts the semantic tokens the theme redefines;
// Total is the number of semantic colour tokens (27); Percent is the
// rounded coverage, the same figure the analytics page shows.
type Theme struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Overrides int    `json:"overrides"`
	Total     int    `json:"total"`
	Percent   int    `json:"percent"`
}

// ThemeDetail is the full override list for one theme, as served by
// GET /api/themes/:id. Each override carries its raw value and the
// value resolved against the primitive palette.
type ThemeDetail struct {
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	Overrides int             `json:"overrides"`
	Total     int             `json:"total"`
	Percent   int             `json:"percent"`
	Tokens    []ResolvedToken `json:"tokens"`
}

// themeOrder is the canonical display order used by every endpoint.
var themeOrder = []struct {
	id   string
	name string
}{
	{"light", "Light"},
	{"dark", "Dark"},
	{"sunset", "Sunset"},
	{"ocean", "Ocean"},
	{"forest", "Forest"},
}

// Store holds everything the server loads once at startup from the
// repository root: the DTCG token sources and the derived lookup maps.
// Handlers recompute analytics and contrast per request, but the token
// sources themselves are read only once.
type Store struct {
	Root string

	// Token rows in source order, grouped by origin.
	PrimitiveColors []TokenEntry `json:"-"`
	Dimensions      []TokenEntry `json:"-"`
	SemanticColors  []TokenEntry `json:"-"`

	// Per-theme semantic overrides (light has none: it is the base).
	DarkOverrides   []TokenEntry `json:"-"`
	SunsetOverrides []TokenEntry `json:"-"`
	OceanOverrides  []TokenEntry `json:"-"`
	ForestOverrides []TokenEntry `json:"-"`

	// primitives maps a primitive token path (for example
	// "color.neutral.200") to its literal value ("#e2e8f0"). Only
	// primitives are reference targets, exactly as in contrast.ts.
	primitives map[string]string

	// byPath maps every token path to its entry, for single-token
	// lookups. Primitive colour paths win over nothing: the three
	// groups use disjoint roots (color.* primitives vs color.*
	// semantic share the "color" root but never the same full path,
	// except that semantic paths are looked up after primitives, so
	// a lookup for a semantic path returns the semantic entry).
	byPath map[string]TokenEntry
	// groupOf records which group a path belongs to.
	groupOf map[string]string
}

// tokenSourceFiles lists every DTCG source the server reads, in load
// order, with the group each file feeds. The set mirrors
// src/lib/tokens.ts exactly.
var tokenSourceFiles = []struct {
	rel   string
	group string
}{
	{"tokens/primitives/color.json", "primitive-color"},
	{"tokens/primitives/dimension.json", "dimension"},
	{"tokens/semantic/color.json", "semantic-color"},
	{"tokens/semantic/color.dark.json", "dark-override"},
	{"tokens/themes/sunset.json", "sunset-override"},
	{"tokens/themes/ocean.json", "ocean-override"},
	{"tokens/themes/forest.json", "forest-override"},
}

// LoadStore reads all DTCG token sources under root and builds the
// lookup maps. It returns an error naming the file when a source is
// missing or is not valid JSON, so a broken token file fails startup
// loudly instead of serving half a design system.
func LoadStore(root string) (*Store, error) {
	s := &Store{
		Root:       root,
		primitives: map[string]string{},
		byPath:     map[string]TokenEntry{},
		groupOf:    map[string]string{},
	}
	for _, src := range tokenSourceFiles {
		rows, err := loadTokenFile(filepath.Join(root, src.rel))
		if err != nil {
			return nil, err
		}
		// Only the three defining groups own a path in the lookup
		// map. Theme override files reuse semantic paths (that is
		// their purpose: they redefine the same tokens), so they
		// must not overwrite the semantic entry or its group.
		if src.group == "primitive-color" || src.group == "dimension" || src.group == "semantic-color" {
			for _, row := range rows {
				s.byPath[row.Path] = row
				s.groupOf[row.Path] = src.group
			}
		}
		switch src.group {
		case "primitive-color":
			s.PrimitiveColors = rows
			for _, row := range rows {
				s.primitives[row.Path] = row.Value
			}
		case "dimension":
			s.Dimensions = rows
		case "semantic-color":
			s.SemanticColors = rows
		case "dark-override":
			s.DarkOverrides = rows
		case "sunset-override":
			s.SunsetOverrides = rows
		case "ocean-override":
			s.OceanOverrides = rows
		case "forest-override":
			s.ForestOverrides = rows
		}
	}
	return s, nil
}

// loadTokenFile reads one DTCG JSON file and flattens it into token
// rows in document order. Keys starting with "$" ($description,
// $type, $value) are metadata, never tokens.
func loadTokenFile(path string) ([]TokenEntry, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read token file %s: %w", path, err)
	}
	var node interface{}
	if err := json.Unmarshal(raw, &node); err != nil {
		return nil, fmt.Errorf("parse token file %s: %w", path, err)
	}
	rows := []TokenEntry{}
	flattenTokenNode(node, "", &rows)
	return rows, nil
}

// flattenTokenNode walks a decoded DTCG tree depth-first. A node is a
// token when it is an object carrying a "$value" key; anything else
// that is an object is a group to recurse into. JSON objects decode
// into Go maps, whose iteration order is random, so the keys of each
// level are sorted to keep the output deterministic. (Document order
// inside a JSON file is not preserved by encoding/json; sorted order
// is the stable substitute, and every consumer sorts or looks up by
// path anyway.)
func flattenTokenNode(node interface{}, prefix string, out *[]TokenEntry) {
	obj, ok := node.(map[string]interface{})
	if !ok {
		return
	}
	keys := make([]string, 0, len(obj))
	for k := range obj {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, key := range keys {
		if strings.HasPrefix(key, "$") {
			continue
		}
		value := obj[key]
		path := key
		if prefix != "" {
			path = prefix + "." + key
		}
		child, isObj := value.(map[string]interface{})
		if !isObj {
			continue
		}
		if raw, hasValue := child["$value"]; hasValue && raw != nil {
			typ := "unknown"
			if t, ok := child["$type"].(string); ok && t != "" {
				typ = t
			}
			*out = append(*out, TokenEntry{
				Path:  path,
				Type:  typ,
				Value: formatTokenValue(raw),
			})
			continue
		}
		flattenTokenNode(value, path, out)
	}
}

// formatTokenValue renders a decoded $value as the string the token
// author wrote. Strings pass through unchanged; JSON numbers use the
// shortest round-trip form, matching JavaScript's String(number) for
// the values this repo uses (1.5 stays "1.5", 24 stays "24").
func formatTokenValue(v interface{}) string {
	switch n := v.(type) {
	case string:
		return n
	case float64:
		return strconv.FormatFloat(n, 'g', -1, 64)
	case bool:
		return strconv.FormatBool(n)
	default:
		return fmt.Sprintf("%v", v)
	}
}

// ResolveValue resolves one raw token value against the primitive
// palette. A "{path}" reference looks the path up in the primitives;
// a literal value is returned unchanged. References are followed
// until a literal is reached (at most ten hops, guarding against a
// reference cycle), and an unknown path is an authoring error, exactly
// as resolveValue in src/lib/contrast.ts throws on one.
func (s *Store) ResolveValue(raw string) (string, error) {
	current := raw
	for hop := 0; hop < 10; hop++ {
		if !strings.HasPrefix(current, "{") || !strings.HasSuffix(current, "}") {
			return current, nil
		}
		path := current[1 : len(current)-1]
		next, ok := s.primitives[path]
		if !ok {
			return "", fmt.Errorf("unresolvable token reference: {%s}", path)
		}
		current = next
	}
	return "", fmt.Errorf("token reference cycle at %q", raw)
}

// ResolveToken resolves one token entry and annotates it with its
// group, CSS variable, and (for semantic colour tokens) utility stem.
// An unresolvable reference is reported as an error.
func (s *Store) ResolveToken(entry TokenEntry) (ResolvedToken, error) {
	resolved, err := s.ResolveValue(entry.Value)
	if err != nil {
		return ResolvedToken{}, err
	}
	group := s.groupOf[entry.Path]
	rt := ResolvedToken{
		Path:        entry.Path,
		Type:        entry.Type,
		Value:       entry.Value,
		Resolved:    resolved,
		Group:       group,
		CSSVariable: TokenCSSVariable(entry.Path),
	}
	if group == "semantic-color" {
		rt.UtilityStem = TokenUtilityStem(entry.Path)
	}
	return rt, nil
}

// AllTokens returns every token row the system defines — primitives
// (colours, then dimensions) followed by the semantic colours — each
// resolved and annotated. That is 47 + 35 + 27 = 109 rows, the same
// TOKEN_TOTAL src/lib/tokens.ts reports.
func (s *Store) AllTokens() ([]ResolvedToken, error) {
	ordered := make([]TokenEntry, 0, len(s.PrimitiveColors)+len(s.Dimensions)+len(s.SemanticColors))
	ordered = append(ordered, s.PrimitiveColors...)
	ordered = append(ordered, s.Dimensions...)
	ordered = append(ordered, s.SemanticColors...)
	out := make([]ResolvedToken, 0, len(ordered))
	for _, entry := range ordered {
		rt, err := s.ResolveToken(entry)
		if err != nil {
			return nil, err
		}
		out = append(out, rt)
	}
	return out, nil
}

// TokenCount returns the number of token rows AllTokens serves.
func (s *Store) TokenCount() int {
	return len(s.PrimitiveColors) + len(s.Dimensions) + len(s.SemanticColors)
}

// FindToken looks a dotted token path up across all groups. The
// second return value is false when no token has that path.
func (s *Store) FindToken(path string) (ResolvedToken, bool, error) {
	entry, ok := s.byPath[path]
	if !ok {
		return ResolvedToken{}, false, nil
	}
	rt, err := s.ResolveToken(entry)
	if err != nil {
		return ResolvedToken{}, true, err
	}
	return rt, true, nil
}

// themeOverrides returns the semantic override rows for a theme id.
// Light is the base set, so it has no overrides.
func (s *Store) themeOverrides(id string) []TokenEntry {
	switch id {
	case "dark":
		return s.DarkOverrides
	case "sunset":
		return s.SunsetOverrides
	case "ocean":
		return s.OceanOverrides
	case "forest":
		return s.ForestOverrides
	default:
		return nil
	}
}

// Themes returns the five themes with their override counts and
// coverage percentages over the 27 semantic colour tokens.
func (s *Store) Themes() []Theme {
	total := len(s.SemanticColors)
	out := make([]Theme, 0, len(themeOrder))
	for _, t := range themeOrder {
		overrides := len(s.themeOverrides(t.id))
		out = append(out, Theme{
			ID:        t.id,
			Name:      t.name,
			Overrides: overrides,
			Total:     total,
			Percent:   roundPercent(overrides, total),
		})
	}
	return out
}

// ThemeDetail returns the full override list for one theme id, each
// override resolved against the primitives. The second return value
// is false for an unknown theme id.
func (s *Store) ThemeDetail(id string) (ThemeDetail, bool, error) {
	var name string
	found := false
	for _, t := range themeOrder {
		if t.id == id {
			name = t.name
			found = true
			break
		}
	}
	if !found {
		return ThemeDetail{}, false, nil
	}
	rows := s.themeOverrides(id)
	tokens := make([]ResolvedToken, 0, len(rows))
	for _, entry := range rows {
		rt, err := s.ResolveToken(entry)
		if err != nil {
			return ThemeDetail{}, true, err
		}
		// Overrides are semantic tokens even though they live in a
		// theme file; present them as such.
		rt.Group = "semantic-color"
		rt.UtilityStem = TokenUtilityStem(entry.Path)
		tokens = append(tokens, rt)
	}
	total := len(s.SemanticColors)
	return ThemeDetail{
		ID:        id,
		Name:      name,
		Overrides: len(rows),
		Total:     total,
		Percent:   roundPercent(len(rows), total),
		Tokens:    tokens,
	}, true, nil
}

// ResolveThemeColors resolves every semantic colour token to a hex
// value for one theme, keyed by the CSS variable name without the
// leading "--" (for example "color-text-default"), matching
// src/app/tokens.css and the keys in data/resolved-colors.json. The
// base semantic set is merged with the theme's overrides first, then
// every value is resolved against the primitives.
func (s *Store) ResolveThemeColors(themeID string) (map[string]string, error) {
	merged := map[string]string{}
	for _, entry := range s.SemanticColors {
		merged[entry.Path] = entry.Value
	}
	for _, entry := range s.themeOverrides(themeID) {
		merged[entry.Path] = entry.Value
	}
	out := make(map[string]string, len(merged))
	for path, raw := range merged {
		resolved, err := s.ResolveValue(raw)
		if err != nil {
			return nil, err
		}
		out[strings.ReplaceAll(path, ".", "-")] = resolved
	}
	return out, nil
}

// ResolveAllThemeColors resolves the semantic colours for the three
// contrast themes (light, dark, sunset), the same three
// resolveThemeColors in src/lib/contrast.ts produces.
func (s *Store) ResolveAllThemeColors() (map[string]map[string]string, error) {
	out := make(map[string]map[string]string, len(ContrastThemes))
	for _, themeID := range ContrastThemes {
		colors, err := s.ResolveThemeColors(themeID)
		if err != nil {
			return nil, err
		}
		out[themeID] = colors
	}
	return out, nil
}

// roundPercent returns Math.round(part/total*100) with the same
// semantics as the TypeScript code; a zero total yields 0 instead of
// a division by zero.
func roundPercent(part, total int) int {
	if total == 0 {
		return 0
	}
	return int(float64(part)/float64(total)*100 + 0.5)
}
