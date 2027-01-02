package main

import (
	"bytes"
	"encoding/json"
	"encoding/xml"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBatchCI(t *testing.T) {
	a, b, dir := t.TempDir(), t.TempDir(), t.TempDir()
	put := func(root, name, data string) {
		path := filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range []string{"a&b.json", "nested/orders.json"} {
		put(a, name, `{"a<&": 1}`)
		put(b, name, `{"a<&": "private-value"}`)
	}
	run := func(want int, args ...string) string {
		t.Helper()
		var out, diag bytes.Buffer
		if got := diffCommand(append(args, a, b), &out, &diag); got != want {
			t.Fatalf("exit %d want %d: %s %s", got, want, out.String(), diag.String())
		}
		if want == 2 && (out.Len() > 0 || diag.Len() == 0) {
			t.Fatal("expected only diagnostics")
		}
		return out.String()
	}
	path := filepath.Join(dir, "results.xml")
	load := func() batchSuite {
		data, err := os.ReadFile(path)
		if err != nil || bytes.Contains(data, []byte("private-value")) {
			t.Fatal("missing or unsafe report", err)
		}
		var suite batchSuite
		if err = xml.Unmarshal(data, &suite); err != nil {
			t.Fatal(err)
		}
		return suite
	}
	var report batchReport
	raw := run(1, "--batch", "--json", "--junit", path, "--allow-changes", "nested/orders.json=1")
	if err := json.Unmarshal([]byte(raw), &report); err != nil || report.Count != 2 || report.Files[1].Status != "allowed" || report.Files[1].Limit != 1 {
		t.Fatal(raw)
	}
	s := load()
	if s.Tests != 2 || s.Failures != 1 || len(s.Cases) != 2 || s.Cases[0].Name != "a&b.json" || s.Cases[0].Failure == nil || !strings.Contains(s.Cases[0].Failure.Details, "a<&") || s.Cases[1].Failure != nil || s.Cases[1].Info == "" {
		t.Fatalf("%+v", s)
	}
	run(2, "--batch", "--junit", path)
	if load().Failures != 1 {
		t.Fatal("overwrote previous report")
	}
	path = filepath.Join(dir, "passed.xml")
	run(0, "--batch", "--junit", path, "--allow-changes", "nested/orders.json=1", "--allow-changes", "a&b.json=1")
	if load().Failures != 0 {
		t.Fatal("allowed changes failed")
	}
	put(a, "removed.json", "null")
	put(b, "added.json", "null")
	path = filepath.Join(dir, "missing.xml")
	run(1, "--batch", "--junit", path, "--allow-changes", "removed.json=99", "--allow-changes", "added.json=99")
	if load().Failures != 4 {
		t.Fatal("missing files must fail")
	}
	for _, spec := range []string{"unknown.json=1", "../a.json=1", "a&b.json=-1", "a&b.json=2.1", "bad"} {
		run(2, "--batch", "--allow-changes", spec)
	}
	run(2, "--batch", "--allow-changes", "a&b.json=1", "--allow-changes", "a&b.json=2")
	run(2, "--junit", path)
	run(2, "--allow-changes", "a&b.json=1")
}
