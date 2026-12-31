package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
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
