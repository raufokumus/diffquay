package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestCompare(t *testing.T) {
	for _, c := range [][3]string{
		{`{"a":1}`, `{"b":1}`, "$/a removed"},
		{`[{"x":1}]`, `[{"x":"1"}]`, "$/0/x type changed (number -> string)"},
		{`{"a":1}`, `{"a":2,"b":true}`, ""},
		{`{"a/b":null}`, `{}`, "$/a~1b removed"},
	} {
		var a, b any
		json.Unmarshal([]byte(c[0]), &a)
		json.Unmarshal([]byte(c[1]), &b)
		if got := strings.Join(compare("$", a, b), ","); got != c[2] {
			t.Errorf("got %s want %s", got, c[2])
		}
	}
}
