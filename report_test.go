package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestReport(t *testing.T) {
	db, err := openStore(filepath.Join(t.TempDir(), "reports.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	c, err := startSession(db, "http://localhost:3000")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = c.Write([]byte(`{"uri":"/users","status":200,"shape":{"name":"","id":0}}`)); err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(404)
		fmt.Fprint(w, `{"id":"private-value"}`)
	}))
	defer server.Close()
	e, err := newEngine(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	id, err := saveReplay(db, 1, e)
	if err != nil {
		t.Fatal(err)
	}
	var payload string
	var r report
	if err = db.QueryRow("SELECT payload FROM reports WHERE id=?", id).Scan(&payload); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(payload, "private-value") || json.Unmarshal([]byte(payload), &r) != nil || len(r.Changes) != 3 {
		t.Fatal(payload)
	}
	if _, err := saveReplay(db, 99, e); err == nil {
		t.Fatal("unknown request")
	}
}

func TestReplayRules(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `{"id":"value","extra":true,"items":[1,2]}`)
	}))
	defer server.Close()
	raw := `{"uri":"/check","status":200,"shape":{"id":0,"items":[1]}}`
	dir := t.TempDir()
	file := filepath.Join(dir, "session.jsonl")
	if err := os.WriteFile(file, []byte(raw+"\n"), 0600); err != nil {
		t.Fatal(err)
	}
	args := []string{"replay", "--target", server.URL, "--file", file, "--ignore", "/id"}
	if run(args) != 0 || run(append(args, "--strict")) != 1 {
		t.Fatal("JSONL rules")
	}
	dbPath := filepath.Join(dir, "test.db")
	db, err := openStore(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	session, err := startSession(db, server.URL)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = session.Write([]byte(raw)); err != nil {
		t.Fatal(err)
	}
	if run([]string{"replay", "--target", server.URL, "--db", dbPath, "--ignore", "/id"}) != 0 {
		t.Fatal("SQLite rules")
	}
	args = []string{"report", dbPath, "1", server.URL, "--strict", "--ignore", "/items", "--ignore", "/id", "--ignore", "/id"}
	if run(args) != 0 {
		t.Fatal("report failed")
	}
	var payload string
	var count int
	if err = db.QueryRow("SELECT payload,changed FROM reports").Scan(&payload, &count); err != nil {
		t.Fatal(err)
	}
	var r report
	if json.Unmarshal([]byte(payload), &r) != nil || count != 1 || strings.Join(r.Changes, ",") != "$/extra added" || !r.Rules.Strict || strings.Join(r.Rules.Ignore, ",") != "/id,/items" {
		t.Fatal(payload)
	}
	if run(append(args, "--ignore", "bad")) != 2 || run(append(args, "--write", "GET")) != 2 {
		t.Fatal("invalid flags accepted")
	}
}
func TestRulesKeepHTTPFindings(t *testing.T) {
	p := policy{strict: true, ignored: map[string]bool{"$/id": true}}
	got, err := p.changes(sample{Status: 200, Shape: json.RawMessage(`{"id":1}`)}, sample{Status: 204})
	if err != nil || strings.Join(got, ",") != "HTTP 200 -> 204,response body presence changed" {
		t.Fatal(got, err)
	}
}
