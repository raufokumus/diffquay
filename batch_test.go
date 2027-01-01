package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestBatch(t *testing.T) {
	a, b := t.TempDir(), t.TempDir()
	put := func(dir, name, data string) {
		t.Helper()
		path := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	check := func(code int, args ...string) string {
		t.Helper()
		var out, diag bytes.Buffer
		if got := diffCommand(append(append([]string{"--batch"}, args...), a, b), &out, &diag); got != code {
			t.Fatalf("got %d want %d: %s %s", got, code, &out, &diag)
		}
		if code == 2 && (out.Len() != 0 || diag.Len() == 0) {
			t.Fatal("expected diagnostics only")
		}
		if bytes.Contains(out.Bytes(), []byte("secret")) || bytes.Contains(diag.Bytes(), []byte("secret")) {
			t.Fatal("scalar leaked")
		}
		return out.String()
	}
	check(2)
	put(a, "nested/orders.json", `{"items":[{"id":"secret","quantity":1}]}`)
	put(b, "nested/orders.json", `{"items":[{"id":7,"quantity":2}]}`)
	put(b, "notes.txt", "not JSON")
	profile := []string{"--json", "--profile", "testdata/ci/orders.json"}
	check(0, profile...)
	check(1)
	put(b, "nested/orders.json", `{"items":[{"id":7,"quantity":"secret"}],"currency":"USD"}`)
	put(a, "old.json", "null")
	put(b, "added.json", "null")
	var r batchReport
	if err := json.Unmarshal([]byte(check(1, profile...)), &r); err != nil {
		t.Fatal(err)
	}
	if r.Count != 4 || len(r.Files) != 3 || r.Files[0].Status != "added" || r.Files[1].File != "nested/orders.json" || len(r.Files[1].Changes) != 2 || r.Files[2].Status != "removed" {
		t.Fatalf("%+v", r)
	}
	put(b, "old.json", "secret")
	check(2, "--json")
	put(b, "old.json", "null")
	put(b, "extra.json", "secret")
	check(2, "--json")
}
