package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/url"
	"regexp"
	"strings"
)

func writeMethod(m string) bool { return m == "POST" || m == "PUT" || m == "PATCH" }
func (s sample) verb() string {
	if s.Method == "" {
		return "GET"
	}
	return s.Method
}

var sensitive = regexp.MustCompile("(?i)(pass(word|phrase|wd)|secret|token|authorization|cookie|api[-_]?key|credit[-_]?card|card[-_]?number|cvv|ssn|private[-_]?key|e[-_]?mail|phone|iban|session[-_]?id)")
var literal = regexp.MustCompile("(?i)([^/ @]+@[^/ @]+|bearer +[^ ]+|eyJ[[:alnum:]_-]+[.][[:alnum:]_-]+[.][[:alnum:]_-]+|[0-9]{13,19}|[[:alnum:]_-]{32,})")

func safeKey(k string) string {
	if literal.MatchString(k) {
		return "[redacted]"
	}
	return k
}
func maskURI(uri string) string {
	parts := strings.Split(uri, "/")
	hide := false
	for i, s := range parts {
		decoded, _ := url.PathUnescape(s)
		if hide || literal.MatchString(decoded) || strings.ContainsAny(decoded, "=/?#") {
			parts[i] = "[redacted]"
		}
		hide = sensitive.MatchString(decoded)
	}
	return strings.Join(parts, "/")
}
func readPayload(r io.Reader) ([]byte, error) {
	raw, err := io.ReadAll(io.LimitReader(r, limit+1))
	if err != nil || len(raw) > limit || !json.Valid(raw) {
		return nil, errors.New("expected valid JSON up to 2 MiB")
	}
	return raw, nil
}
func (e *engine) repeat(old sample) (sample, []byte, error) {
	if old.Redacted || maskURI(old.URI) != old.URI || strings.Contains(old.URI, "[redacted]") {
		return sample{}, nil, errors.New("cannot replay a masked path")
	}
	if old.verb() == "GET" && e.writeVerb == "" {
		return e.fetch(old.URI)
	}
	if !writeMethod(old.verb()) || e.writeVerb != old.verb() || !json.Valid(e.replacement) {
		return sample{}, nil, errors.New("write replay requires the matching method and fresh JSON")
	}
	return e.send(old.verb(), old.URI, e.replacement)
}
