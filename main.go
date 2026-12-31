package main

import (
	"encoding/json"
	"fmt"
	"os"
	"reflect"
	"sort"
	"strings"
)

func compare(path string, a, b any) []string {
	var changes []string
	if reflect.TypeOf(a) != reflect.TypeOf(b) {
		return []string{fmt.Sprintf("%s type changed (%s -> %s)", path, kind(a), kind(b))}
	}
	switch x := a.(type) {
	case map[string]any:
		y := b.(map[string]any)
		for k, v := range x {
			p := path + "/" + strings.NewReplacer("~", "~0", "/", "~1").Replace(k)
			if w, ok := y[k]; ok {
				changes = append(changes, compare(p, v, w)...)
			} else {
				changes = append(changes, p+" removed")
			}
		}
	case []any:
		y := b.([]any)
		for i := 0; i < min(len(x), len(y)); i++ {
			changes = append(changes, compare(fmt.Sprintf("%s/%d", path, i), x[i], y[i])...)
		}
	}
	sort.Strings(changes)
	return changes
}
func run(args []string) int {
	if len(args) == 0 || args[0] == "--help" || args[0] == "-h" {
		help()
		return 0
	}
	if args[0] == "explore" {
		return explore()
	}
	if args[0] == "spec" {
		return specCommand(args[1:])
	}
	if args[0] == "report" {
		return reportCommand(args[1:])
	}
	if len(args) > 0 && (args[0] == "history" || args[0] == "record" || args[0] == "replay") {
		return httpCommand(args)
	}
	if len(args) != 2 {
		fmt.Fprintln(os.Stderr, "Usage: diffquay before.json after.json")
		return 2
	}
	var data [2]any
	for i, name := range args {
		raw, err := os.ReadFile(name)
		if err == nil {
			err = json.Unmarshal(raw, &data[i])
		}
		if err != nil {
			fmt.Fprintln(os.Stderr, name, err)
			return 2
		}
	}
	changes := compare("$", data[0], data[1])
	for _, c := range changes {
		fmt.Println(c)
	}
	if len(changes) > 0 {
		return 1
	}
	fmt.Println("No field removals or type changes detected")
	return 0
}
func main() { os.Exit(run(os.Args[1:])) }
func kind(v any) string {
	switch v.(type) {
	case float64:
		return "number"
	case bool:
		return "boolean"
	case string:
		return "string"
	case []any:
		return "array"
	case map[string]any:
		return "object"
	default:
		return "null"
	}
}
