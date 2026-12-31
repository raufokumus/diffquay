package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestContract(t *testing.T) {
	base := "testdata/baseline.yaml"
	a, err := loadSpec(base)
	if err != nil {
		t.Fatal(err)
	}
	b, err := loadSpec("testdata/breaking.json")
	if err != nil {
		t.Fatal(err)
	}
	if got := compareSpecs(a, b); len(got) != 2 || !strings.Contains(got[0], "balance") || !strings.Contains(got[1], "name") {
		t.Fatal(got)
	}
	raw, _ := os.ReadFile(base)
	for _, c := range []struct {
		from, to string
		code     int
	}{
		{"type: number", "type: number", 0},
		{"type: number", "type: number}\n        note: {type: string", 0},
		{"get:", "post:", 1},
		{"get:", "get:\n      parameters: [{name: q, in: query, required: true, schema: {type: string}}]", 1},
		{"3.0.3", "3.1.0", 2},
		{"#/components/schemas/User", "other.yaml#/User", 2},
	} {
		file := filepath.Join(t.TempDir(), "candidate.yaml")
		if err := os.WriteFile(file, []byte(strings.ReplaceAll(string(raw), c.from, c.to)), 0600); err != nil {
			t.Fatal(err)
		}
		if got := specCommand([]string{base, file}); got != c.code {
			t.Fatalf("%s got %d", c.to, got)
		}
	}
}

