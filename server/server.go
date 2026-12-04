package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"
)

// Server is the HTTP API. It holds the loaded token Store and serves
// every route from it, recomputing analytics and contrast per request
// so the numbers always reflect the current repo state — the same
// recompute-on-request behaviour as the Next.js route handlers.
//
// Routes (all GET; anything else gets 405):
//
//	GET /health                 - liveness plus token/theme counts
//	GET /api/tokens             - all 109 token rows (?group= filter)
//	GET /api/tokens/:path       - one token, resolved (dotted path)
//	GET /api/themes             - the five themes with coverage
//	GET /api/themes/:id         - one theme's overrides, resolved
//	GET /api/contrast           - the 34-pair x 3-theme table (?theme=)
//	GET /api/analytics          - the full AnalyticsReport
//	GET /api/analytics.csv      - the CSV export of the report
//
// Errors are clean JSON: {"error": "..."} with the matching status
// (400 for a bad query value, 404 for an unknown route, token, or
// theme, 405 for a wrong method, 500 when the repo data itself fails
// to load or resolve).
type Server struct {
	store *Store
}

// NewServer loads the token store for root and returns a Server ready
// to serve. A missing or broken token file fails here, at startup,
// instead of halfway through the first request.
func NewServer(root string) (*Server, error) {
	store, err := LoadStore(root)
	if err != nil {
		return nil, err
	}
	return &Server{store: store}, nil
}

// errorEnvelope is the JSON body of every error response.
type errorEnvelope struct {
	Error string `json:"error"`
}

// writeJSON encodes v as JSON with the given status code and the
// application/json content type.
func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
}

// writeError writes a clean JSON error with the given status code.
func writeError(w http.ResponseWriter, status int, format string, args ...interface{}) {
	writeJSON(w, status, errorEnvelope{Error: fmt.Sprintf(format, args...)})
}

// Handler returns the http.Handler for the server: the router wrapped
// in the request logger.
func (s *Server) Handler() http.Handler {
	return loggingMiddleware(http.HandlerFunc(s.route))
}

// loggingMiddleware logs one line per request: method, path, status,
// and duration. The status is captured by a small ResponseWriter
// wrapper; the default when a handler never calls WriteHeader is
// 200, which is what net/http sends.
func loggingMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		log.Printf("%s %s %d %s", r.Method, r.URL.Path, rec.status, time.Since(start).Round(time.Microsecond))
	})
}

// statusRecorder records the status code written by a handler.
type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (rec *statusRecorder) WriteHeader(status int) {
	rec.status = status
	rec.ResponseWriter.WriteHeader(status)
}

// route dispatches by method and path. Only GET is served; anything
// else is a 405 with a JSON body.
func (s *Server) route(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "method %s not allowed; only GET is supported", r.Method)
		return
	}
	path := r.URL.Path
	switch {
	case path == "/health":
		s.handleHealth(w, r)
	case path == "/api/tokens":
		s.handleTokens(w, r)
	case strings.HasPrefix(path, "/api/tokens/"):
		s.handleToken(w, r, strings.TrimPrefix(path, "/api/tokens/"))
	case path == "/api/themes":
		s.handleThemes(w, r)
	case strings.HasPrefix(path, "/api/themes/"):
		s.handleTheme(w, r, strings.TrimPrefix(path, "/api/themes/"))
	case path == "/api/contrast":
		s.handleContrast(w, r)
	case path == "/api/analytics":
		s.handleAnalytics(w, r)
	case path == "/api/analytics.csv":
		s.handleAnalyticsCSV(w, r)
	default:
		writeError(w, http.StatusNotFound, "unknown route: %s", path)
	}
}

// healthResponse is the GET /health body.
type healthResponse struct {
	Status     string `json:"status"`
	Service    string `json:"service"`
	TokenCount int    `json:"tokenCount"`
	ThemeCount int    `json:"themeCount"`
	Root       string `json:"root"`
}

// handleHealth answers the liveness probe. It never touches the
// source tree, so it stays fast even while analytics is recomputed
// elsewhere.
func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, healthResponse{
		Status:     "ok",
		Service:    "prism-server",
		TokenCount: s.store.TokenCount(),
		ThemeCount: len(themeOrder),
		Root:       s.store.Root,
	})
}

// tokensResponse is the GET /api/tokens body.
type tokensResponse struct {
	Count  int             `json:"count"`
	Tokens []ResolvedToken `json:"tokens"`
}

// validTokenGroups are the accepted ?group= values. "primitive"
// covers the primitive colours, "dimension" the spacing/type/radius
// tokens, "semantic" the semantic colours; "all" (or no parameter)
// returns everything.
var validTokenGroups = map[string]bool{
	"all": true, "primitive": true, "dimension": true, "semantic": true,
}

// groupMatches reports whether a resolved token belongs to the
// requested group filter.
func groupMatches(token ResolvedToken, group string) bool {
	switch group {
	case "all", "":
		return true
	case "primitive":
		return token.Group == "primitive-color"
	case "dimension":
		return token.Group == "dimension"
	case "semantic":
		return token.Group == "semantic-color"
	default:
		return false
	}
}

// handleTokens serves all token rows: primitives + dimensions +
// semantic colours, each with its raw and resolved value. The
// optional ?group= query filters to one group; any other value is a
// 400, because silently ignoring a filter would return data the
// caller did not ask for.
func (s *Server) handleTokens(w http.ResponseWriter, r *http.Request) {
	group := r.URL.Query().Get("group")
	if group != "" && !validTokenGroups[group] {
		writeError(w, http.StatusBadRequest, "unknown group %q; expected one of: all, primitive, dimension, semantic", group)
		return
	}
	all, err := s.store.AllTokens()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to resolve tokens: %v", err)
		return
	}
	filtered := make([]ResolvedToken, 0, len(all))
	for _, token := range all {
		if groupMatches(token, group) {
			filtered = append(filtered, token)
		}
	}
	writeJSON(w, http.StatusOK, tokensResponse{Count: len(filtered), Tokens: filtered})
}

// handleToken serves one token by dotted path, for example
// /api/tokens/color.surface.default. The path is looked up across
// all groups; an unknown path is a 404, and a path containing a
// slash (a second segment) is a 404 too, since token paths never
// contain slashes.
func (s *Server) handleToken(w http.ResponseWriter, r *http.Request, path string) {
	if path == "" || strings.Contains(path, "/") {
		writeError(w, http.StatusNotFound, "unknown token: %s", path)
		return
	}
	token, found, err := s.store.FindToken(path)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to resolve token %q: %v", path, err)
		return
	}
	if !found {
		writeError(w, http.StatusNotFound, "unknown token: %s", path)
		return
	}
	writeJSON(w, http.StatusOK, token)
}

// themesResponse is the GET /api/themes body.
type themesResponse struct {
	Count  int     `json:"count"`
	Themes []Theme `json:"themes"`
}

// handleThemes lists the five themes with their override counts and
// coverage percentages over the 27 semantic colour tokens.
func (s *Server) handleThemes(w http.ResponseWriter, r *http.Request) {
	themes := s.store.Themes()
	writeJSON(w, http.StatusOK, themesResponse{Count: len(themes), Themes: themes})
}

// handleTheme serves one theme's overrides, each resolved against
// the primitives. An unknown theme id is a 404.
func (s *Server) handleTheme(w http.ResponseWriter, r *http.Request, id string) {
	if id == "" || strings.Contains(id, "/") {
		writeError(w, http.StatusNotFound, "unknown theme: %s", id)
		return
	}
	detail, found, err := s.store.ThemeDetail(id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to resolve theme %q: %v", id, err)
		return
	}
	if !found {
		writeError(w, http.StatusNotFound, "unknown theme: %s", id)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

// handleContrast serves the 34-pair x 3-theme contrast table computed
// from the resolved token values. The optional ?theme= query narrows
// the ratios (and the AA verdicts) to one theme; any other value is
// a 400.
func (s *Server) handleContrast(w http.ResponseWriter, r *http.Request) {
	themeFilter := r.URL.Query().Get("theme")
	if themeFilter != "" {
		valid := false
		for _, id := range ContrastThemes {
			if id == themeFilter {
				valid = true
				break
			}
		}
		if !valid {
			writeError(w, http.StatusBadRequest, "unknown theme %q; expected one of: light, dark, sunset", themeFilter)
			return
		}
	}
	table, err := s.store.BuildContrastTable()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to compute contrast table: %v", err)
		return
	}
	if themeFilter != "" {
		table = filterContrastTable(table, themeFilter)
	}
	writeJSON(w, http.StatusOK, table)
}

// filterContrastTable narrows a contrast table to a single theme:
// the themes list, the per-pair ratios and verdicts, and the pass
// counts all describe that theme only.
func filterContrastTable(table ContrastTable, themeID string) ContrastTable {
	pairs := make([]ContrastRow, 0, len(table.Pairs))
	pass := 0
	for _, row := range table.Pairs {
		ratios := map[string]float64{themeID: row.Ratios[themeID]}
		passes := map[string]bool{themeID: row.PassesAA[themeID]}
		if passes[themeID] {
			pass++
		}
		pairs = append(pairs, ContrastRow{
			FG:       row.FG,
			BG:       row.BG,
			Intent:   row.Intent,
			Ratios:   ratios,
			PassesAA: passes,
		})
	}
	return ContrastTable{
		AAThreshold: table.AAThreshold,
		Themes:      []string{themeID},
		Pairs:       pairs,
		PassCount:   pass,
		TotalChecks: len(pairs),
	}
}

// handleAnalytics serves the full analytics report: token adoption
// over the 27 semantic colour tokens, usage counts for the 10
// components, and theme coverage for all five themes.
func (s *Server) handleAnalytics(w http.ResponseWriter, r *http.Request) {
	report, err := s.store.GetAnalytics()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to compute analytics: %v", err)
		return
	}
	writeJSON(w, http.StatusOK, report)
}

// handleAnalyticsCSV serves the same report as CSV, in the exact
// shape buildAnalyticsCsv produces: the header
// "section,token_or_component,used_or_count", one row per semantic
// token, then one row per component. The content type and
// disposition match the Next.js /api/analytics.csv route.
func (s *Server) handleAnalyticsCSV(w http.ResponseWriter, r *http.Request) {
	report, err := s.store.GetAnalytics()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to compute analytics: %v", err)
		return
	}
	csv := BuildAnalyticsCSV(report.Adoption, report.Usage)
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="prism-analytics.csv"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(csv))
}
