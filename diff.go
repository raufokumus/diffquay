package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"sort"
	"strings"
)

type policy struct {
	strict  bool
	ignored map[string]bool
}

type finding struct {
	Path   string `json:"path"`
	Change string `json:"change"`
	Before string `json:"before,omitempty"`
	After  string `json:"after,omitempty"`
}

func (f finding) String() string {
	switch f.Change {
	case "type", "length":
		return fmt.Sprintf("%s %s changed (%s -> %s)", f.Path, f.Change, f.Before, f.After)
	default:
		return f.Path + " " + f.Change
	}
}

var escapeKey = strings.NewReplacer("~", "~0", "/", "~1")

func (p policy) findings(root string, a, b any) []finding {
	out := []finding{}
	var walk func(string, any, any)
	walk = func(path string, a, b any) {
		if p.ignored[path] {
			return
		}
		if kind(a) != kind(b) {
			out = append(out, finding{path, "type", kind(a), kind(b)})
			return
		}
		switch x := a.(type) {
		case map[string]any:
			y := b.(map[string]any)
			for k, v := range x {
				child := path + "/" + escapeKey.Replace(k)
				if w, ok := y[k]; ok {
					walk(child, v, w)
				} else if !p.ignored[child] {
					out = append(out, finding{Path: child, Change: "removed"})
				}
			}
			if p.strict {
				for k := range y {
					if _, ok := x[k]; !ok {
						child := path + "/" + escapeKey.Replace(k)
						if !p.ignored[child] {
							out = append(out, finding{Path: child, Change: "added"})
						}
					}
				}
			}
		case []any:
			y := b.([]any)
			if p.strict && len(x) != len(y) {
				out = append(out, finding{path, "length", fmt.Sprint(len(x)), fmt.Sprint(len(y))})
			}
			for i := 0; i < min(len(x), len(y)); i++ {
				walk(fmt.Sprintf("%s/%d", path, i), x[i], y[i])
			}
		}
	}
	walk(root, a, b)
	sort.Slice(out, func(i, j int) bool { return out[i].Path < out[j].Path })
	return out
}

func messages(changes []finding) []string {
	var result []string
	for _, f := range changes {
		result = append(result, f.String())
	}
	sort.Strings(result)
	return result
}

func compare(path string, a, b any) []string {
	return messages(policy{}.findings(path, a, b))
}

func diffCommand(args []string, out, errOut io.Writer) int {
	flags := flag.NewFlagSet("diff", flag.ContinueOnError)
	flags.SetOutput(errOut)
	flags.Usage = func() { fmt.Fprintln(errOut, "Usage: diffquay diff [options] BEFORE AFTER"); flags.PrintDefaults() }
	var p policy
	machine := flags.Bool("json", false, "Emit structured JSON without scalar values")
	p.bind(flags)
	if err := flags.Parse(args); err != nil {
		if err == flag.ErrHelp {
			return 0
		}
		return 2
	}
	if flags.NArg() != 2 {
		flags.Usage()
		return 2
	}
	return compareFiles(flags.Args(), p, *machine, out, errOut)
}

func compareFiles(args []string, p policy, machine bool, out, errOut io.Writer) int {
	if len(args) != 2 {
		fmt.Fprintln(errOut, "Usage: diffquay before.json after.json")
		return 2
	}
	var data [2]any
	for i, name := range args {
		raw, err := os.ReadFile(name)
		if err == nil {
			err = json.Unmarshal(raw, &data[i])
		}
		if err != nil {
			fmt.Fprintln(errOut, name, err)
			return 2
		}
	}
	changes := p.findings("$", data[0], data[1])
	if machine {
		if err := json.NewEncoder(out).Encode(map[string]any{"count": len(changes), "changes": changes}); err != nil {
			fmt.Fprintln(errOut, err)
			return 2
		}
	} else if len(changes) == 0 {
		if p.strict || len(p.ignored) > 0 {
			fmt.Fprintln(out, "No matching structural changes detected")
		} else {
			fmt.Fprintln(out, "No field removals or type changes detected")
		}
	} else {
		for _, line := range messages(changes) {
			fmt.Fprintln(out, line)
		}
	}
	if len(changes) > 0 {
		return 1
	}
	return 0
}

func (p *policy) bind(flags *flag.FlagSet) {
	if p.ignored == nil {
		p.ignored = map[string]bool{}
	}
	flags.BoolVar(&p.strict, "strict", false, "Also detect added keys and array length changes")
	flags.Func("ignore", "Skip a JSON Pointer subtree, e.g. /meta/id (repeatable)", func(s string) error {
		if !strings.HasPrefix(s, "/") || strings.Contains(strings.NewReplacer("~0", "", "~1", "").Replace(s), "~") {
			return fmt.Errorf("expected a JSON Pointer starting with / and using ~0 or ~1 escapes")
		}
		p.ignored["$"+s] = true
		return nil
	})
}
