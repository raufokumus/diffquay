package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestPortableReport(t *testing.T) {
	var hits atomic.Int32
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if r.Method != "GET" || r.URL.Path != "/orders" {
			t.Error("unexpected request")
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"private-value","new":true}`))
	}))
	defer api.Close()
	raw := `{"before":{"method":"GET","uri":"/orders","status":200,"shape":{"id":0}},"rules":{"strict":true,"ignore":["/id"]}}`
	var out bytes.Buffer
	if err := portableReport(api.URL, strings.NewReader(raw), &out); err != nil {
		t.Fatal(err)
	}
	var metrics map[string]int
	if json.Unmarshal(out.Bytes(), &metrics) != nil || len(metrics) != 3 || metrics["changed"] != 1 || metrics["status"] != 200 || !strings.Contains(out.String(), `"ms"`) {
		t.Fatalf("unexpected metrics %s", out.String())
	}
	for _, bad := range []string{strings.Replace(raw, "GET", "POST", 1), strings.Replace(raw, "/orders", "//remote", 1), strings.Replace(raw, "/id", "bad", 1), raw + raw} {
		if portableReport(api.URL, strings.NewReader(bad), &out) == nil {
			t.Fatal("invalid input accepted")
		}
	}
	if hits.Load() != 1 {
		t.Fatal("invalid recording caused a request")
	}
}
