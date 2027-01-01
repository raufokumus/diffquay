package main

import (
	"os"
)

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
	if args[0] == "diff" && (len(args) != 2 || args[1] == "--help" || args[1] == "-h") {
		return diffCommand(args[1:], os.Stdout, os.Stderr)
	}
	return compareFiles(args, policy{}, false, os.Stdout, os.Stderr)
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
