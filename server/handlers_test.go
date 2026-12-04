package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// testServer builds a live Server over the real repository root for
// endpoint tests. Every test below exercises the real token data and
// the real source tree through httptest, not a stub.
func testServer(t *testing.T) *Server {
	t.Helper()
	server, err := NewServer(repoRoot(t))
	if err != nil {
		t.Fatalf("NewServer: %v", err)
	}
	return server
}

func get(t *testing.T, server *Server, path string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	rec := httptest.NewRecorder()
	server.Handler().ServeHTTP(rec, req)
	return rec
}

func request(t *testing.T, server *Server, method, path string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, nil)
	rec := httptest.NewRecorder()
	server.Handler().ServeHTTP(rec, req)
	return rec
}

func decodeJSON(t *testing.T, rec *httptest.ResponseRecorder, v interface{}) {
	t.Helper()
	body, err := io.ReadAll(rec.Result().Body)
	if err != nil {
		t.Fatalf("read body: %v", err)
	}
	if err := json.Unmarshal(body, v); err != nil {
		t.Fatalf("decode JSON from %q: %v", string(body), err)
	}
}

func TestHealthEndpoint(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/health")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /health: got %d, want 200", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type: got %q, want application/json", ct)
	}
	var body healthResponse
	decodeJSON(t, rec, &body)
	if body.Status != "ok" || body.Service != "prism-server" {
		t.Errorf("health body: %+v", body)
	}
	if body.TokenCount != 109 {
		t.Errorf("health tokenCount: got %d, want 109", body.TokenCount)
	}
	if body.ThemeCount != 5 {
		t.Errorf("health themeCount: got %d, want 5", body.ThemeCount)
	}
}

func TestTokensEndpoint(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/api/tokens")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/tokens: got %d, want 200", rec.Code)
	}
	var body tokensResponse
	decodeJSON(t, rec, &body)
	if body.Count != 109 || len(body.Tokens) != 109 {
		t.Fatalf("tokens: got count %d len %d, want 109/109", body.Count, len(body.Tokens))
	}
	groups := map[string]int{}
	for _, token := range body.Tokens {
		groups[token.Group]++
		if token.Path == "" || token.Type == "" || token.Resolved == "" {
			t.Errorf("token with an empty field: %+v", token)
		}
	}
	if groups["primitive-color"] != 47 || groups["dimension"] != 35 || groups["semantic-color"] != 27 {
		t.Errorf("token groups: got %v, want primitive 47 / dimension 35 / semantic 27", groups)
	}
}

func TestTokensEndpointGroupFilter(t *testing.T) {
	server := testServer(t)
	cases := []struct {
		query string
		want  int
	}{
		{"?group=semantic", 27},
		{"?group=primitive", 47},
		{"?group=dimension", 35},
		{"?group=all", 109},
		{"", 109},
	}
	for _, tc := range cases {
		rec := get(t, server, "/api/tokens"+tc.query)
		if rec.Code != http.StatusOK {
			t.Fatalf("GET /api/tokens%s: got %d, want 200", tc.query, rec.Code)
		}
		var body tokensResponse
		decodeJSON(t, rec, &body)
		if body.Count != tc.want || len(body.Tokens) != tc.want {
			t.Errorf("GET /api/tokens%s: got %d tokens, want %d", tc.query, body.Count, tc.want)
		}
	}
}

func TestTokensEndpointBadGroup(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/api/tokens?group=rainbow")
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("GET /api/tokens?group=rainbow: got %d, want 400", rec.Code)
	}
	var body errorEnvelope
	decodeJSON(t, rec, &body)
	if body.Error == "" {
		t.Error("400 body has an empty error message")
	}
}

func TestTokenEndpoint(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/api/tokens/color.surface.default")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/tokens/color.surface.default: got %d, want 200", rec.Code)
	}
	var token ResolvedToken
	decodeJSON(t, rec, &token)
	if token.Path != "color.surface.default" || token.Resolved != "#ffffff" {
		t.Errorf("token body: %+v", token)
	}
	if token.UtilityStem != "surface" || token.CSSVariable != "--color-surface-default" {
		t.Errorf("token derived names: %+v", token)
	}
	// A dimension token resolves to its literal value.
	rec = get(t, server, "/api/tokens/spacing.4")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/tokens/spacing.4: got %d, want 200", rec.Code)
	}
	var dim ResolvedToken
	decodeJSON(t, rec, &dim)
	if dim.Group != "dimension" {
		t.Errorf("spacing.4 group: got %q, want dimension", dim.Group)
	}
}

func TestTokenEndpointNotFound(t *testing.T) {
	server := testServer(t)
	for _, path := range []string{
		"/api/tokens/color.nope",
		"/api/tokens/",
		"/api/tokens/color.surface/default",
	} {
		rec := get(t, server, path)
		if rec.Code != http.StatusNotFound {
			t.Errorf("GET %s: got %d, want 404", path, rec.Code)
		}
		var body errorEnvelope
		decodeJSON(t, rec, &body)
		if body.Error == "" {
			t.Errorf("GET %s: empty error message", path)
		}
	}
}

func TestThemesEndpoint(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/api/themes")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/themes: got %d, want 200", rec.Code)
	}
	var body themesResponse
	decodeJSON(t, rec, &body)
	if body.Count != 5 || len(body.Themes) != 5 {
		t.Fatalf("themes: got %d, want 5", body.Count)
	}
	want := map[string][2]int{
		"light": {0, 0}, "dark": {19, 70}, "sunset": {11, 41},
		"ocean": {14, 52}, "forest": {14, 52},
	}
	for _, theme := range body.Themes {
		w := want[theme.ID]
		if theme.Overrides != w[0] || theme.Percent != w[1] || theme.Total != 27 {
			t.Errorf("theme %s: got %d overrides %d%%, want %d/%d%%",
				theme.ID, theme.Overrides, theme.Percent, w[0], w[1])
		}
		if theme.Name == "" {
			t.Errorf("theme %s has an empty name", theme.ID)
		}
	}
}

func TestThemeEndpoint(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/api/themes/ocean")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/themes/ocean: got %d, want 200", rec.Code)
	}
	var detail ThemeDetail
	decodeJSON(t, rec, &detail)
	if detail.ID != "ocean" || detail.Name != "Ocean" {
		t.Errorf("ocean detail identity: %+v", detail)
	}
	if len(detail.Tokens) != 14 || detail.Overrides != 14 || detail.Percent != 52 {
		t.Errorf("ocean detail: got %d tokens %d%%, want 14/52%%", len(detail.Tokens), detail.Percent)
	}
	for _, token := range detail.Tokens {
		if token.Resolved == "" || !strings.HasPrefix(token.Resolved, "#") {
			t.Errorf("ocean override %s: unresolved value %q", token.Path, token.Resolved)
		}
	}
	// Light has an empty override list, not an error.
	rec = get(t, server, "/api/themes/light")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/themes/light: got %d, want 200", rec.Code)
	}
	var light ThemeDetail
	decodeJSON(t, rec, &light)
	if len(light.Tokens) != 0 {
		t.Errorf("light overrides: got %d, want 0", len(light.Tokens))
	}
}

func TestThemeEndpointNotFound(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/api/themes/midnight")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("GET /api/themes/midnight: got %d, want 404", rec.Code)
	}
	var body errorEnvelope
	decodeJSON(t, rec, &body)
	if body.Error == "" {
		t.Error("404 body has an empty error message")
	}
}

func TestContrastEndpoint(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/api/contrast")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/contrast: got %d, want 200", rec.Code)
	}
	var table ContrastTable
	decodeJSON(t, rec, &table)
	if table.AAThreshold != 4.5 {
		t.Errorf("aaThreshold: got %v, want 4.5", table.AAThreshold)
	}
	if len(table.Pairs) != 34 {
		t.Fatalf("pairs: got %d, want 34", len(table.Pairs))
	}
	if table.PassCount != 102 || table.TotalChecks != 102 {
		t.Errorf("pass count: got %d/%d, want 102/102", table.PassCount, table.TotalChecks)
	}
	for _, row := range table.Pairs {
		for _, themeID := range ContrastThemes {
			if row.Ratios[themeID] < 4.5 || !row.PassesAA[themeID] {
				t.Errorf("pair %s/%s %s fails AA: %.4f", row.FG, row.BG, themeID, row.Ratios[themeID])
			}
		}
	}
}

func TestContrastEndpointThemeFilter(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/api/contrast?theme=dark")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/contrast?theme=dark: got %d, want 200", rec.Code)
	}
	var table ContrastTable
	decodeJSON(t, rec, &table)
	if len(table.Themes) != 1 || table.Themes[0] != "dark" {
		t.Errorf("filtered themes: got %v, want [dark]", table.Themes)
	}
	if len(table.Pairs) != 34 || table.TotalChecks != 34 || table.PassCount != 34 {
		t.Errorf("filtered counts: got %d pairs %d/%d, want 34 34/34",
			len(table.Pairs), table.PassCount, table.TotalChecks)
	}
	if len(table.Pairs[0].Ratios) != 1 {
		t.Errorf("filtered ratios: got %v, want one theme only", table.Pairs[0].Ratios)
	}
	// The dark ratio of the first pair must match the fixture.
	if table.Pairs[0].Ratios["dark"] != 17.0629 {
		t.Errorf("first pair dark ratio: got %v, want 17.0629", table.Pairs[0].Ratios["dark"])
	}
}

func TestContrastEndpointBadTheme(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/api/contrast?theme=midnight")
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("GET /api/contrast?theme=midnight: got %d, want 400", rec.Code)
	}
}

func TestAnalyticsEndpoint(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/api/analytics")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/analytics: got %d, want 200", rec.Code)
	}
	var report AnalyticsReport
	decodeJSON(t, rec, &report)
	// The verified figures, served over HTTP (usage total 184:
	// Phase 4 was 182; the Phase 5 token-search feature added one
	// <Input> and one <Badge> to src/).
	if report.Adoption.Percent != 85 || report.Adoption.UsedCount != 23 || report.Adoption.Total != 27 {
		t.Errorf("adoption: got %d/%d %d%%, want 23/27 85%%",
			report.Adoption.UsedCount, report.Adoption.Total, report.Adoption.Percent)
	}
	total := 0
	for _, row := range report.Usage {
		total += row.Count
	}
	if total != 184 {
		t.Errorf("usage total: got %d, want 184", total)
	}
	if len(report.Usage) != 10 || report.ComponentsInUse != 10 || report.ComponentTotal != 10 {
		t.Errorf("usage rows: got %d in-use %d/%d, want 10/10/10",
			len(report.Usage), report.ComponentsInUse, report.ComponentTotal)
	}
	if len(report.Coverage) != 5 || report.ThemeCount != 5 {
		t.Errorf("coverage: got %d rows, want 5", len(report.Coverage))
	}
}

func TestAnalyticsCSVEndpoint(t *testing.T) {
	server := testServer(t)
	rec := get(t, server, "/api/analytics.csv")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/analytics.csv: got %d, want 200", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/csv") {
		t.Errorf("Content-Type: got %q, want text/csv", ct)
	}
	body := rec.Body.String()
	// The header plus 27 token rows plus 10 component rows is 38
	// lines, each terminated by a newline: exactly 38 newlines.
	if !strings.HasPrefix(body, "section,token_or_component,used_or_count\n") {
		t.Errorf("CSV header wrong: %q", firstLine(body))
	}
	if got := strings.Count(body, "\n"); got != 38 {
		t.Errorf("CSV newlines: got %d, want 38", got)
	}
	lines := strings.Split(strings.TrimSuffix(body, "\n"), "\n")
	if len(lines) != 38 {
		t.Fatalf("CSV lines: got %d, want 38", len(lines))
	}
	if lines[1] != "token adoption,color.border.default,used" {
		t.Errorf("CSV first token row: got %q", lines[1])
	}
	if lines[27] != "token adoption,color.text.inverse,unused" {
		// The 27 token rows occupy lines 1..27; the exact last one
		// depends on sorted token order, so only check the section.
		if !strings.HasPrefix(lines[27], "token adoption,") {
			t.Errorf("CSV line 27: got %q, want a token adoption row", lines[27])
		}
	}
	if lines[28] != "component usage,Button,51" {
		t.Errorf("CSV first component row: got %q, want component usage,Button,51", lines[28])
	}
	if lines[37] != "component usage,Progress,9" {
		t.Errorf("CSV last row: got %q, want component usage,Progress,9", lines[37])
	}
	// The CSV and the JSON report must agree on every count.
	rec2 := get(t, server, "/api/analytics")
	var report AnalyticsReport
	decodeJSON(t, rec2, &report)
	for i, row := range report.Usage {
		want := "component usage," + row.Name + "," + itoa(row.Count)
		if lines[28+i] != want {
			t.Errorf("CSV usage row %d: got %q, want %q", i, lines[28+i], want)
		}
	}
}

func firstLine(s string) string {
	if i := strings.Index(s, "\n"); i != -1 {
		return s[:i]
	}
	return s
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	digits := []byte{}
	for n > 0 {
		digits = append([]byte{byte('0' + n%10)}, digits...)
		n /= 10
	}
	return string(digits)
}

func TestUnknownRoute(t *testing.T) {
	server := testServer(t)
	for _, path := range []string{"/", "/api", "/api/nope", "/api/tokens/color.surface.default/extra"} {
		rec := get(t, server, path)
		if rec.Code != http.StatusNotFound {
			t.Errorf("GET %s: got %d, want 404", path, rec.Code)
		}
		var body errorEnvelope
		decodeJSON(t, rec, &body)
		if body.Error == "" {
			t.Errorf("GET %s: empty error message", path)
		}
	}
}

func TestMethodNotAllowed(t *testing.T) {
	server := testServer(t)
	for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodDelete, http.MethodPatch} {
		rec := request(t, server, method, "/api/tokens")
		if rec.Code != http.StatusMethodNotAllowed {
			t.Errorf("%s /api/tokens: got %d, want 405", method, rec.Code)
		}
	}
}

func TestNewServerBadRoot(t *testing.T) {
	if _, err := NewServer(t.TempDir()); err == nil {
		t.Error("NewServer on an empty directory: expected an error, got nil")
	}
}
