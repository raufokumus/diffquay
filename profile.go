package main

import (
	"encoding/json"
	"errors"
	"io"
	"os"
	"strings"
	"unicode/utf16"
	"unicode/utf8"
)

// A portable profile never supplies a network target or write options.
func readProfile(file string) (policy, error) {
	f, err := os.Open(file)
	if err != nil {
		return policy{}, err
	}
	defer f.Close()
	const limit = 64 << 10
	raw, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil {
		return policy{}, err
	}
	invalid := errors.New("invalid DiffQuay v1 profile (maximum 64 KiB)")
	var doc map[string]json.RawMessage
	var rules map[string]json.RawMessage
	var name string
	var version int
	var strict *bool
	var paths []string
	if len(raw) > limit || !utf8.Valid(raw) || json.Unmarshal(raw, &doc) != nil || len(doc) != 3 ||
		json.Unmarshal(doc["version"], &version) != nil || version != 1 ||
		json.Unmarshal(doc["name"], &name) != nil || strings.TrimSpace(name) == "" || len(utf16.Encode([]rune(name))) > 64 ||
		strings.IndexFunc(name, func(r rune) bool { return r < 32 || r == 127 }) >= 0 ||
		json.Unmarshal(doc["rules"], &rules) != nil || len(rules) != 2 ||
		json.Unmarshal(rules["strict"], &strict) != nil || strict == nil ||
		json.Unmarshal(rules["ignore"], &paths) != nil || paths == nil || len(paths) > 32 {
		return policy{}, invalid
	}
	p := policy{strict: *strict, ignored: map[string]bool{}}
	for _, path := range paths {
		if !validProfilePointer(path) {
			return policy{}, invalid
		}
		p.ignored["$"+path] = true
	}
	return p, nil
}

func validProfilePointer(path string) bool {
	return validPointer(path) && len(utf16.Encode([]rune(path))) <= 256 && strings.IndexFunc(path, func(r rune) bool { return r < 32 }) < 0
}

func validPointer(path string) bool {
	return strings.HasPrefix(path, "/") && !strings.Contains(strings.NewReplacer("~0", "", "~1", "").Replace(path), "~")
}
