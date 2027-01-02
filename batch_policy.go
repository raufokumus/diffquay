package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
	"unicode/utf8"
)

type endpointPolicy struct {
	rules policy
	limit int
}
type batchPolicy struct {
	defaults  endpointPolicy
	endpoints map[string]endpointPolicy
}

// Decode each object without silently accepting duplicate keys or case aliases.
func policyObject(raw []byte) (map[string]json.RawMessage, error) {
	d := json.NewDecoder(bytes.NewReader(raw))
	token, err := d.Token()
	if err != nil || token != json.Delim('{') {
		return nil, fmt.Errorf("expected a JSON object")
	}
	fields := map[string]json.RawMessage{}
	for d.More() {
		key, err := d.Token()
		if err != nil {
			return nil, err
		}
		name, ok := key.(string)
		if !ok {
			return nil, fmt.Errorf("invalid key")
		}
		if _, exists := fields[name]; exists {
			return nil, fmt.Errorf("duplicate key %q", name)
		}
		var value json.RawMessage
		if err := d.Decode(&value); err != nil {
			return nil, err
		}
		if string(value) == "null" {
			return nil, fmt.Errorf("null is not allowed for %q", name)
		}
		fields[name] = value
	}
	if _, err := d.Token(); err != nil {
		return nil, err
	}
	if _, err := d.Token(); err != io.EOF {
		return nil, fmt.Errorf("unexpected trailing data")
	}
	return fields, nil
}

func endpointRules(raw json.RawMessage, base endpointPolicy) (endpointPolicy, error) {
	fields, err := policyObject(raw)
	if err != nil {
		return base, err
	}
	for name, value := range fields {
		switch name {
		case "strict":
			if json.Unmarshal(value, &base.rules.strict) != nil {
				return base, fmt.Errorf("strict must be boolean")
			}
		case "ignore":
			var paths []string
			if json.Unmarshal(value, &paths) != nil || len(paths) > 32 {
				return base, fmt.Errorf("ignore must be an array of up to 32 JSON pointers")
			}
			base.rules.ignored = make(map[string]bool, len(paths))
			for _, path := range paths {
				if !validProfilePointer(path) {
					return base, fmt.Errorf("invalid ignore pointer %q", path)
				}
				base.rules.ignored["$"+path] = true
			}
		case "maxChanges":
			n, err := strconv.ParseUint(string(value), 10, 31)
			if err != nil {
				return base, fmt.Errorf("maxChanges must be a nonnegative integer up to 2147483647")
			}
			base.limit = int(n)
		default:
			return base, fmt.Errorf("unknown rule %q", name)
		}
	}
	return base, nil
}

func readBatchPolicy(path string) (batchPolicy, error) {
	var config batchPolicy
	f, err := os.Open(path)
	if err != nil {
		return config, err
	}
	defer f.Close()
	const maxBytes = 1 << 20
	raw, err := io.ReadAll(io.LimitReader(f, maxBytes+1))
	if err != nil {
		return config, err
	}
	if len(raw) > maxBytes || !utf8.Valid(raw) {
		return config, fmt.Errorf("expected UTF-8 policy up to 1 MiB")
	}
	doc, err := policyObject(raw)
	if err != nil {
		return config, err
	}
	if string(doc["version"]) != "1" {
		return config, fmt.Errorf("expected policy version 1")
	}
	for key := range doc {
		if key != "version" && key != "defaults" && key != "endpoints" {
			return config, fmt.Errorf("unknown policy key %q", key)
		}
	}
	if value, ok := doc["defaults"]; ok {
		config.defaults, err = endpointRules(value, config.defaults)
		if err != nil {
			return config, fmt.Errorf("defaults: %w", err)
		}
	}
	entries, err := policyObject(doc["endpoints"])
	if err != nil {
		return config, fmt.Errorf("endpoints: %w", err)
	}
	config.endpoints = make(map[string]endpointPolicy, len(entries))
	for name, value := range entries {
		if !validSnapshotPath(name) || strings.ContainsAny(name, "*?") {
			return config, fmt.Errorf("invalid endpoint path %q", name)
		}
		rules, err := endpointRules(value, config.defaults)
		if err != nil {
			return config, fmt.Errorf("endpoint %q: %w", name, err)
		}
		config.endpoints[name] = rules
	}
	return config, nil
}
