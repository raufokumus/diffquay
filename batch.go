package main

import (
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"os"
	"slices"
	"strings"
)

type snapshotResult struct {
	File    string    `json:"file"`
	Status  string    `json:"status"`
	Changes []finding `json:"changes"`
	Limit   int       `json:"limit,omitempty"`
}

type plannedSnapshot struct {
	File string `json:"file"`
	ruleSnapshot
	MaxChanges int `json:"maxChanges"`
}
type batchReport struct {
	plan  []plannedSnapshot
	Files []snapshotResult `json:"files"`
	Count int              `json:"count"`
}

func compareBatch(before, after string, config batchPolicy, machine, preview bool, junit string, out, errOut io.Writer) int {
	report, err := config.scanSnapshots(before, after, preview)

	if err == nil && junit != "" {
		err = report.writeJUnit(junit)
	}
	if err != nil {
		fmt.Fprintln(errOut, err)
		return 2
	}
	if preview {
		err = json.NewEncoder(out).Encode(report.plan)
	} else if machine {
		err = json.NewEncoder(out).Encode(report)
	} else {
		var b strings.Builder
		for _, r := range report.Files {
			fmt.Fprintf(&b, "%s %q", r.Status, r.File)
			if r.Limit > 0 {
				fmt.Fprintf(&b, " (limit %d)", r.Limit)
			}
			b.WriteByte('\n')
			for _, change := range r.Changes {
				fmt.Fprintf(&b, "  %q\n", change.String())
			}
		}
		fmt.Fprintf(&b, "%d files, %d findings\n", len(report.Files), report.Count)
		_, err = io.WriteString(out, b.String())
	}
	if err != nil {
		fmt.Fprintln(errOut, err)
		return 2
	}
	if slices.ContainsFunc(report.Files, snapshotResult.failed) {
		return 1
	}
	return 0
}

func (config batchPolicy) scanSnapshots(before, after string, preview bool) (batchReport, error) {
	var report batchReport
	var roots [2]fs.FS
	const baseline, candidate = 1, 2
	sides := map[string]int{}
	for i, dir := range []string{before, after} {
		root, err := os.OpenRoot(dir)
		if err != nil {
			return report, err
		}
		defer root.Close()
		roots[i] = root.FS()
		err = fs.WalkDir(roots[i], ".", func(name string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if d.IsDir() || !strings.HasSuffix(name, ".json") {
				return nil
			}
			if !d.Type().IsRegular() {
				return fmt.Errorf("expected regular snapshot %q", name)
			}
			sides[name] |= 1 << i
			return nil
		})
		if err != nil {
			return report, err
		}
	}
	if len(sides) == 0 {
		return report, fmt.Errorf("no .json snapshots found")
	}
	for _, name := range slices.Sorted(maps.Keys(config.endpoints)) {
		if sides[name] == 0 {
			return report, fmt.Errorf("no snapshot matches %q", name)
		}
	}
	for _, name := range slices.Sorted(maps.Keys(sides)) {
		settings, ok := config.endpoints[name]
		if !ok {
			settings = config.defaults
		}
		if preview {
			report.plan = append(report.plan, plannedSnapshot{name, settings.rules.snapshot(), settings.limit})
			continue
		}
		var values [2]any
		for i, root := range roots {
			if sides[name]&(1<<i) == 0 {
				continue
			}
			raw, err := fs.ReadFile(root, name)
			if err != nil {
				return report, err
			}
			if json.Unmarshal(raw, &values[i]) != nil {
				return report, fmt.Errorf("invalid JSON in %s %q", []string{"baseline", "candidate"}[i], name)
			}
		}
		r := snapshotResult{File: name, Limit: settings.limit, Status: "passed", Changes: []finding{}}
		switch sides[name] {
		case baseline:
			r.Status = "removed"
			report.Count++
		case candidate:
			r.Status = "added"
			report.Count++
		default:
			r.Changes = settings.rules.findings("$", values[0], values[1])
			if len(r.Changes) > 0 {
				r.Status = "changed"
				if len(r.Changes) <= r.Limit {
					r.Status = "allowed"
				}
				report.Count += len(r.Changes)
			}
		}
		report.Files = append(report.Files, r)
	}
	return report, nil
}
