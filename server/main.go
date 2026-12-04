package main

import (
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

// main starts prism-server: it parses the flags, loads the token
// store from the repository root, and serves the JSON API until it is
// stopped. The process exits non-zero when the root cannot be loaded,
// so a bad checkout fails at startup instead of serving stale data.
//
// Usage:
//
//	prism-server [--root <repo root>] [--port <port>]
//
// The root defaults to the working directory; the server resolves
// tokens/ and src/ underneath it. The port defaults to 8080.
func main() {
	rootFlag := flag.String("root", ".", "repository root holding tokens/ and src/")
	portFlag := flag.Int("port", 8080, "port to listen on")
	flag.Parse()

	root, err := filepath.Abs(*rootFlag)
	if err != nil {
		log.Fatalf("resolve root %q: %v", *rootFlag, err)
	}
	if _, err := os.Stat(filepath.Join(root, "tokens")); err != nil {
		log.Fatalf("root %q has no tokens/ directory: %v", root, err)
	}
	if _, err := os.Stat(filepath.Join(root, "src")); err != nil {
		log.Fatalf("root %q has no src/ directory: %v", root, err)
	}

	server, err := NewServer(root)
	if err != nil {
		log.Fatalf("load token store: %v", err)
	}

	addr := fmt.Sprintf(":%d", *portFlag)
	httpServer := &http.Server{
		Addr:         addr,
		Handler:      server.Handler(),
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 30 * time.Second,
	}
	log.Printf("prism-server listening on %s (root %s, %d tokens, %d themes)",
		addr, root, server.store.TokenCount(), len(themeOrder))
	if err := httpServer.ListenAndServe(); err != nil {
		log.Fatalf("serve: %v", err)
	}
}
