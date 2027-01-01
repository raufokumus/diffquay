package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func TestPrivateWrites(t *testing.T) {
	for _, method := range []string{"POST", "PUT", "PATCH"} {
		t.Run(method, func(t *testing.T) {
			const raw = `{"password":"private-pass","list":[{"apiKey":"private-key"}],"mail":"me@example.org"}`
			calls := 0
			api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				data, _ := io.ReadAll(r.Body)
				if r.Method != method || string(data) != raw || r.Header.Get("Authorization") != "" || r.Header.Get("Content-Type") != "application/json" {
					t.Error("forwarding mismatch")
				}
				w.Header().Set("Content-Type", "application/json")
				io.WriteString(w, `{"me@example.org":"private-answer","token":{"private-key":"secret"}}`)
			}))
			defer api.Close()
			e, _ := newEngine(api.URL)
			db, err := openStore(filepath.Join(t.TempDir(), "privacy.db"))
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			c, _ := startSession(db, api.URL)
			e.out = c
			send := func(payload string) int {
				req := httptest.NewRequest(method, "/api/users/42", strings.NewReader(payload))
				req.Header.Set("Content-Type", "application/json")
				req.Header.Set("Authorization", "private-auth")
				w := httptest.NewRecorder()
				e.ServeHTTP(w, req)
				return w.Code
			}
			if send(raw) != 405 {
				t.Fatal("default write accepted")
			}
			e.allowWrites = true
			if send("invalid") != 400 || send(raw) != 200 {
				t.Fatal("body handling")
			}
			var record, report string
			if err = db.QueryRow("select payload from requests").Scan(&record); err != nil {
				t.Fatal(err)
			}
			if _, err = saveReplay(db, 1, e); err == nil {
				t.Fatal("write without approval")
			}
			var sink bytes.Buffer
			e.replay(strings.NewReader(record), &sink)
			if calls != 1 || !strings.Contains(sink.String(), "SKIP") {
				t.Fatal("bulk sent write")
			}
			e.writeVerb = method
			e.replacement = []byte(raw)
			if _, err = saveReplay(db, 1, e); err != nil {
				t.Fatal(err)
			}
			if err = db.QueryRow("select payload from reports").Scan(&report); err != nil {
				t.Fatal(err)
			}
			for _, s := range []string{record, report} {
				if !json.Valid([]byte(s)) || strings.Contains(s, "private") || strings.Contains(s, "example.org") || !strings.Contains(s, method) {
					t.Fatal("sensitive data or invalid metadata")
				}
			}
			doc, err := loadSpec("contracts/openapi.yaml")
			if err != nil {
				t.Fatal(err)
			}
			q := query{Target: api.URL, Path: "/api/users/42", Method: method, Body: raw}
			if _, err = probe(doc, q); err == nil {
				t.Fatal("unconfirmed write")
			}
			q.Confirm = true
			q.Body = "[]"
			if _, err = probe(doc, q); err == nil {
				t.Fatal("invalid schema")
			}
			q.Body = raw
			if _, err = probe(doc, q); err != nil || calls != 3 {
				t.Fatal(err, calls)
			}
		})
	}
}
func TestMaskedRoutes(t *testing.T) {
	for _, path := range []string{"/token/sensitive", "/u/me%40example.org", "/pay/4111111111111111"} {
		if !strings.Contains(maskURI(path), "[redacted]") {
			t.Fatal(path)
		}
	}
}
