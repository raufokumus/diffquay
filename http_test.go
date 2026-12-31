package main

import (
	"bytes"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoundTrip(t *testing.T) {
	v1 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "" || r.Header.Get("Cookie") != "" {
			t.Error("credentials forwarded")
		}
		if r.URL.Path == "/empty" {
			w.WriteHeader(204)
			return
		}
		fmt.Fprint(w, `{"name":"private","balance":12345}`)
	}))
	defer v1.Close()
	v2 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/empty" {
			fmt.Fprint(w, "null")
			return
		}
		w.WriteHeader(409)
		fmt.Fprint(w, `{"balance":"10"}`)
	}))
	defer v2.Close()
	var log, report bytes.Buffer
	e, err := newEngine(v1.URL)
	if err != nil {
		t.Fatal(err)
	}
	e.out = &log
	for _, path := range []string{"/user", "/empty"} {
		r := httptest.NewRequest("GET", path, nil)
		r.Header.Set("Authorization", "secret")
		r.Header.Set("Cookie", "x=secret")
		w := httptest.NewRecorder()
		e.ServeHTTP(w, r)
		if path == "/user" && !strings.Contains(w.Body.String(), "private") {
			t.Fatal(w.Body.String())
		}
	}
	if strings.Contains(log.String(), "private") || strings.Contains(log.String(), "12345") || strings.Contains(log.String(), "secret") {
		t.Fatal("leak")
	}
	if e.replay(bytes.NewReader(log.Bytes()), &report) != 0 {
		t.Fatal(report.String())
	}
	report.Reset()
	next, err := newEngine(v2.URL)
	if err != nil {
		t.Fatal(err)
	}
	if next.replay(&log, &report) != 1 {
		t.Fatal(report.String())
	}
	for _, want := range []string{"HTTP 200 -> 409", "$/name removed", "number -> string", "body presence changed", "2 replayed, 2 changed"} {
		if !strings.Contains(report.String(), want) {
			t.Fatal(report.String())
		}
	}
}
func TestBoundaries(t *testing.T) {
	for _, target := range []string{"http://example.org:80", "http://127.0.0.1:90/path", "http://user@localhost:80"} {
		if _, err := newEngine(target); err == nil {
			t.Fatal(target)
		}
	}
	e, _ := newEngine("http://localhost:8000")
	for _, r := range []*http.Request{httptest.NewRequest("POST", "/", nil), httptest.NewRequest("GET", "/?token=x", nil)} {
		w := httptest.NewRecorder()
		e.ServeHTTP(w, r)
		if w.Code != 405 && w.Code != 400 {
			t.Fatal(w.Code)
		}
	}
	if e.replay(strings.NewReader("invalid"), &bytes.Buffer{}) != 2 {
		t.Fatal("invalid input accepted")
	}
}
