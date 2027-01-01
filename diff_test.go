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
