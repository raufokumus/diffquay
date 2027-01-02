package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"sort"
	"strconv"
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
	var walk func(string, any, any, patterns)
	walk = func(path string, a, b any, pending patterns) {
		if kind(a) != kind(b) {
			out = append(out, finding{path, "type", kind(a), kind(b)})
			return
		}
		switch x := a.(type) {
		case map[string]any:
			y := b.(map[string]any)
			for k, v := range x {
				key := escapeKey.Replace(k)
				child := path + "/" + key
				next, skip := pending.step(key, false)
				if skip {
					continue
				}
				if w, ok := y[k]; ok {
					walk(child, v, w, next)
				} else {
					out = append(out, finding{Path: child, Change: "removed"})
				}
			}
			if p.strict {
				for k := range y {
					if _, ok := x[k]; !ok {
						key := escapeKey.Replace(k)
						child := path + "/" + key
						_, skip := pending.step(key, false)
						if !skip {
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
				key := fmt.Sprint(i)
				next, skip := pending.step(key, true)
				if !skip {
					walk(path+"/"+key, x[i], y[i], next)
				}
			}
		}
	}
	var paths patterns
	for path := range p.ignored {
		paths = append(paths, strings.TrimPrefix(path, "$/"))
	}
	walk(root, a, b, paths)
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
	batch := flags.Bool("batch", false, "Compare two directories of JSON snapshots recursively")
	limits := fileLimits{}
	var configPath string
	preview := flags.Bool("preview", false, "Batch only: print effective rules as JSON without reading responses")
	flags.Func("policy", "Batch only: load a versioned JSON policy instead of inline rules or a profile", func(file string) error {
		if file == "" || configPath != "" {
			return fmt.Errorf("provide exactly one policy file")
		}
		configPath = file
		return nil
	})
	flags.Func("allow-changes", "Batch only: relative/path.json=N (repeatable, default zero)", limits.add)
	var junit string
	flags.Func("junit", "Batch only: write one test per file to a new XML file", func(path string) error {
		if path == "" || junit != "" {
			return fmt.Errorf("provide one nonempty output path")
		}
		junit = path
		return nil
	})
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
	if *batch {
		config := batchPolicy{defaults: endpointPolicy{rules: p}, endpoints: map[string]endpointPolicy{}}
		if *preview && junit != "" {
			fmt.Fprintln(errOut, "--preview cannot write JUnit")
			return 2
		}
		if configPath != "" {
			mixed := false
			flags.Visit(func(f *flag.Flag) {
				switch f.Name {
				case "strict", "ignore", "profile", "allow-changes":
					mixed = true
				}
			})
			if mixed {
				fmt.Fprintln(errOut, "--policy cannot be combined with --profile, --strict, --ignore or --allow-changes")
				return 2
			}
			var err error
			config, err = readBatchPolicy(configPath)
			if err != nil {
				fmt.Fprintln(errOut, err)
				return 2
			}
		}
		for name, n := range limits {
			config.endpoints[name] = endpointPolicy{rules: p, limit: n}
		}
		return compareBatch(flags.Arg(0), flags.Arg(1), config, *machine, *preview, junit, out, errOut)
	}
	if len(limits) > 0 || junit != "" || configPath != "" || *preview {
		fmt.Fprintln(errOut, "--policy, --preview, --allow-changes and --junit require --batch")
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
	var loaded, inline bool
	flags.Func("profile", "Load one portable JSON profile instead of inline rules", func(file string) error {
		if loaded || inline {
			return fmt.Errorf("use one profile without inline rules")
		}
		profile, err := readProfile(file)
		if err != nil {
			return err
		}
		*p = profile
		loaded = true
		return nil
	})
	flags.BoolFunc("strict", "Also detect added keys and array length changes", func(value string) error {
		if loaded {
			return fmt.Errorf("cannot combine --profile with inline rules")
		}
		v, err := strconv.ParseBool(value)
		if err != nil {
			return err
		}
		inline = true
		p.strict = v
		return nil
	})
	flags.Func("ignore", "Skip a subtree, e.g. /items/*/id (repeatable)", func(s string) error {
		if loaded {
			return fmt.Errorf("cannot combine --profile with inline rules")
		}
		inline = true
		if !validPointer(s) {
			return fmt.Errorf("expected a JSON Pointer starting with / and using ~0 or ~1 escapes")
		}
		p.ignored["$"+s] = true
		return nil
	})
}

// Each entry is the unconsumed suffix of one escaped pointer.
// A star matches any array index, but only a literal star on objects.
type patterns []string

func (paths patterns) step(key string, array bool) (patterns, bool) {
	var next patterns
	for _, path := range paths {
		segment, tail, more := strings.Cut(path, "/")
		if segment != key && !(array && segment == "*") {
			continue
		}
		if !more {
			return nil, true
		}
		next = append(next, tail)
	}
	return next, false
}
