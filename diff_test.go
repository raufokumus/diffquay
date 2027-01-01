package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDiffOptions(t *testing.T) {
	dir := t.TempDir()
	file := func(name, body string) string {
		f := filepath.Join(dir, name)
		if err := os.WriteFile(f, []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
		return f
	}
	a := file("a", `{"a/b":{"~id":"secret"},"items":[1,2],"gone":true,"meta":1,"metadata":1}`)
	b := file("b", `{"a/b":{"~id":42},"items":["secret"],"new":null,"meta":2,"metadata":false}`)
	bad := file("bad", "{")
	for _, tc := range []struct {
		args  []string
		code  int
		paths string
	}{
		{[]string{"--json", a, b}, 1, "$/a~1b/~0id:type $/gone:removed $/items/0:type $/metadata:type"},
		{[]string{"--strict", "--json", "--ignore", "/a~1b/~0id", "--ignore", "/items/0", "--ignore", "/meta", a, b}, 1, "$/gone:removed $/items:length $/metadata:type $/new:added"},
		{[]string{"--json", "--strict", "--ignore", "/gone", "--ignore", "/items", "--ignore", "/a~1b", "--ignore", "/metadata", "--ignore", "/new", a, b}, 0, ""},
		{[]string{"--json", "--ignore", "/x~2", a, b}, 2, ""},
		{[]string{"--json", "--ignore", "x", a, b}, 2, ""},
		{[]string{"--json", bad, b}, 2, ""},
		{[]string{"--json", a}, 2, ""},
	} {
		var out, diag strings.Builder
		code := diffCommand(tc.args, &out, &diag)
		if code != tc.code || strings.Contains(out.String(), "secret") {
			t.Fatalf("%v: %d %s %s", tc.args, code, out.String(), diag.String())
		}
		if code == 2 {
			if out.Len() != 0 || diag.Len() == 0 {
				t.Fatal("expected diagnostics only")
			}
			continue
		}
		var result struct {
			Count   int
			Changes []finding
		}
		if err := json.Unmarshal([]byte(out.String()), &result); err != nil || result.Changes == nil || len(result.Changes) != result.Count {
			t.Fatal(out.String())
		}
		var paths []string
		for _, c := range result.Changes {
			paths = append(paths, c.Path+":"+c.Change)
		}
		if strings.Join(paths, " ") != tc.paths {
			t.Fatal(out.String())
		}
	}
}

func TestPortableProfile(t *testing.T) {
	dir := "testdata/ci/"
	profile := dir + "orders.json"
	for _, tc := range []struct {
		args []string
		code int
	}{
		{[]string{"--profile", profile, dir + "baseline.json", dir + "candidate.json"}, 0},
		{[]string{"--profile", profile, dir + "baseline.json", dir + "breaking.json"}, 1},
		{[]string{"--profile", profile, "--strict", "a", "b"}, 2},
		{[]string{"--ignore", "/id", "--profile", profile, "a", "b"}, 2},
		{[]string{"--profile", profile, "--profile", profile, "a", "b"}, 2},
	} {
		var out, diag strings.Builder
		if got := diffCommand(tc.args, &out, &diag); got != tc.code {
			t.Fatal(tc.args, got, diag.String())
		}
	}
	file := filepath.Join(t.TempDir(), "profile.json")
	for _, body := range []string{
		`{"version":1,"name":"X","rules":{"strict":true,"ignore":null}}`,
		`{"version":2,"name":"X","rules":{"strict":true,"ignore":[]}}`,
		`{"version":1,"name":"X","rules":{"strict":null,"ignore":[]}}`,
		`{"version":1,"name":"X","target":"http://localhost:4000","rules":{"strict":true,"ignore":[]}}`,
		`{"version":1,"name":"X","rules":{"strict":true,"ignore":["bad"]}}`,
		strings.Repeat(" ", 65537),
	} {
		if err := os.WriteFile(file, []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := readProfile(file); err == nil {
			t.Fatal("invalid profile accepted")
		}
	}
}

func TestWildcardReplay(t *testing.T) {
	p := policy{strict: true, ignored: map[string]bool{"$/items/*/id": true, "$/items/0/qty": true, "$/matrix/*/*/a~1b": true, "$/obj/*/id": true}}
	a := sample{Status: 200, Shape: json.RawMessage(`{"items":[{"id":1,"qty":1},{"id":2},{"qty":2}],"matrix":[[{"a/b":3}]],"obj":{"0":{"id":1}}}`)}
	b := sample{Status: 200, Shape: json.RawMessage(`{"items":[{"id":"x","qty":"1"},{},{"id":1,"qty":true},{}],"matrix":[[{}]],"obj":{"0":{}}}`)}
	got, err := p.changes(a, b)
	if err != nil || strings.Join(got, ",") != "$/items length changed (3 -> 4),$/items/2/qty type changed (number -> boolean),$/obj/0/id removed" {
		t.Fatal(got, err)
	}
}
