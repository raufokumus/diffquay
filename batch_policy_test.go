package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBatchPolicy(t *testing.T) {
	dir := t.TempDir()
	before, after := filepath.Join(dir, "before"), filepath.Join(dir, "after")
	path := filepath.Join(dir, "policy.json")
	write := func(name, body string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(name), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(name, []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	run := func(code int, opts ...string) []byte {
		t.Helper()
		var out, diag bytes.Buffer
		args := append([]string{"--batch", "--json", "--policy", path}, opts...)
		if got := diffCommand(append(args, before, after), &out, &diag); got != code {
			t.Fatalf("got %d want %d: %s %s", got, code, &out, &diag)
		}
		if code == 2 && (out.Len() != 0 || diag.Len() == 0) {
			t.Fatal("expected diagnostics only")
		}
		return out.Bytes()
	}
	for _, name := range []string{"a.json", "nested/b.json", "z.json"} {
		write(filepath.Join(before, name), `{"items":[{"id":1}]}`)
		write(filepath.Join(after, name), `{"items":[{"id":"private"}],"extra":1}`)
	}
	write(path, `{"version":1,"defaults":{"ignore":["/items/*/id"],"strict":true,"maxChanges":1},"endpoints":{"a.json":{"strict":false},"nested/b.json":{"ignore":[],"maxChanges":0}}}`)
	var plan []plannedSnapshot
	if err := json.Unmarshal(run(0, "--preview"), &plan); err != nil || len(plan) != 3 || plan[0].Strict || plan[1].MaxChanges != 0 || len(plan[1].Ignore) != 0 || !plan[2].Strict {
		t.Fatal(err, plan)
	}
	var report batchReport
	if err := json.Unmarshal(run(1), &report); err != nil || report.Count != 3 || len(report.Files) != 3 || report.Files[0].Status != "passed" || report.Files[1].Status != "changed" || report.Files[2].Status != "allowed" {
		t.Fatal(err, report)
	}
	for _, args := range [][]string{{"--strict=false"}, {"--ignore", "/id"}, {"--allow-changes", "a.json=1"}, {"--profile", "testdata/ci/orders.json"}, {"--policy", path}, {"--preview", "--junit", filepath.Join(dir, "unused.xml")}} {
		run(2, args...)
	}
	write(filepath.Join(after, "z.json"), "invalid")
	run(0, "--preview")
	run(2)
	write(path, `{"version":1,"endpoints":{"missing.json":{}}}`)
	run(2, "--preview")
}

func TestInvalidBatchPolicies(t *testing.T) {
	path := filepath.Join(t.TempDir(), "policy.json")
	for _, doc := range []string{
		`{}`, `{"version":2,"endpoints":{}}`, `{"version":1,"endpoints":[]} `, `{"version":1,"endpoints":{}} {}`,
		`{"version":1,"endpoints":{"a.json":{},"a.json":{}}}`,
		`{"version":1,"endpoints":{"../a.json":{}}}`, `{"version":1,"endpoints":{"*.json":{}}}`,
		`{"version":1,"endpoints":{},"target":"http://localhost:3000"}`,
		`{"version":1,"endpoints":{},"defaults":{"strict":true,"strict":false}}`,
		`{"version":1,"endpoints":{},"defaults":{"maxChanges":-1}}`,
		`{"version":1,"endpoints":{},"defaults":{"maxChanges":1.5}}`,
		`{"version":1,"endpoints":{},"defaults":{"Strict":false}}`,
		`{"version":1,"endpoints":{},"defaults":{"strict":null}}`,
		`{"version":1,"endpoints":{},"defaults":{"ignore":["/bad~9"]}}`,
		strings.Repeat(" ", 1<<20) + `{"version":1,"endpoints":{}}`,
	} {
		if err := os.WriteFile(path, []byte(doc), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := readBatchPolicy(path); err == nil {
			t.Errorf("accepted %.160s", doc)
		}
	}
}
