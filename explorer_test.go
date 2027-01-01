package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestExplorer(t *testing.T) {
	doc, err := loadSpec("contracts/openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	ops := discover(doc)
	if len(ops) != 3 || ops[0].Method != "GET" {
		t.Fatal(ops)
	}
	for _, test := range []struct {
		status     int
		mime, body string
		pass       bool
	}{
		{200, "application/json; charset=UTF-8", `{"balance":42}`, true},
		{200, "application/json", `{"balance":"private-value"}`, false},
		{200, "text/plain", "ok", false},
		{200, "application/json", "invalid", false},
		{401, "application/json", "{}", false},
	} {
		api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", test.mime)
			w.WriteHeader(test.status)
			fmt.Fprint(w, test.body)
		}))
		v, err := probe(doc, query{Path: ops[0].Path, Target: api.URL})
		api.Close()
		data, _ := json.Marshal(v)
		if err != nil || strings.Contains(string(data), "private-value") || (v.Checked && len(v.Issues) == 0) != test.pass {
			t.Fatal(err, string(data))
		}
	}
	if _, err := probe(doc, query{Path: ops[0].Path, Target: "http://example.com:80"}); err == nil {
		t.Fatal("external target")
	}
}

func TestExplorerTemplate(t *testing.T) {
	doc, err := parseSpec([]byte(`openapi: 3.0.3
info: {title: Catalog, version: "1"}
paths:
  /items/{id}:
    parameters:
      - {in: path, name: id, required: true, schema: {type: string}}
    get:
      responses:
        "204": {description: No content}
    delete:
      responses:
        "204": {description: No content}
`))
	if err != nil {
		t.Fatal(err)
	}
	ops := discover(doc)
	if len(ops) != 2 || ops[0].Params[0] != "id" {
		t.Fatal(ops)
	}
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.RequestURI != "/items/hello%20world" {
			t.Error(r.RequestURI)
		}
		w.WriteHeader(204)
	}))
	defer api.Close()
	q := query{Target: api.URL, Path: "/items/{id}"}
	if _, err := probe(doc, q); err == nil {
		t.Fatal("missing parameter")
	}
	q.Params = map[string]string{"id": "hello world"}
	v, err := probe(doc, q)
	if err != nil || !v.Checked || len(v.Issues) > 0 {
		t.Fatal(v, err)
	}
}

