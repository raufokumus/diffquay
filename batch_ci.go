package main

import (
	"encoding/xml"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"slices"
	"strconv"
	"strings"
)

type fileLimits map[string]int

func (limits fileLimits) add(spec string) error {
	i := strings.LastIndexByte(spec, '=')
	if i < 1 {
		return fmt.Errorf("expected relative/path.json=N")
	}
	name := spec[:i]
	n, err := strconv.ParseUint(spec[i+1:], 10, 31)
	if err != nil || !fs.ValidPath(name) || strings.Contains(name, "\\") || !strings.HasSuffix(name, ".json") {
		return fmt.Errorf("use a relative .json path with forward slashes and a nonnegative integer")
	}
	if _, ok := limits[name]; ok {
		return fmt.Errorf("duplicate limit for %q", name)
	}
	limits[name] = int(n)
	return nil
}

func (report *batchReport) applyLimits(limits fileLimits) error {
	pending := maps.Clone(limits)
	for i := range report.Files {
		r := &report.Files[i]
		r.Limit = limits[r.File]
		delete(pending, r.File)
		// A missing snapshot always fails, regardless of the allowed change count.
		if r.Status == "changed" && len(r.Changes) <= r.Limit {
			r.Status = "allowed"
		}
	}
	if len(pending) > 0 {
		return fmt.Errorf("no snapshot for limit %q", slices.Sorted(maps.Keys(pending))[0])
	}
	return nil
}

func (r snapshotResult) failed() bool { return r.Status != "passed" && r.Status != "allowed" }

type batchSuite struct {
	XMLName  xml.Name    `xml:"testsuite"`
	Name     string      `xml:"name,attr"`
	Tests    int         `xml:"tests,attr"`
	Failures int         `xml:"failures,attr"`
	Cases    []batchCase `xml:"testcase"`
}
type batchCase struct {
	Name    string        `xml:"name,attr"`
	Class   string        `xml:"classname,attr"`
	Failure *batchFailure `xml:"failure,omitempty"`
	Info    string        `xml:"system-out,omitempty"`
}
type batchFailure struct {
	Message string `xml:"message,attr"`
	Details string `xml:",chardata"`
}

func (report batchReport) writeJUnit(path string) error {
	suite := batchSuite{Name: "DiffQuay", Tests: len(report.Files)}
	for _, r := range report.Files {
		c := batchCase{Name: r.File, Class: "DiffQuay.Snapshots"}
		if r.failed() {
			suite.Failures++
			failure := &batchFailure{Message: "Snapshot " + r.Status}
			if r.Status == "changed" {
				failure.Message = fmt.Sprintf("Change count %d exceeds limit %d", len(r.Changes), r.Limit)
				failure.Details = strings.Join(messages(r.Changes), "\n")
			}
			c.Failure = failure
		} else if r.Status == "allowed" {
			c.Info = fmt.Sprintf("Changes %d of %d allowed", len(r.Changes), r.Limit)
		}
		suite.Cases = append(suite.Cases, c)
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	enc := xml.NewEncoder(f)
	enc.Indent("", "  ")
	err = enc.Encode(suite)
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		os.Remove(path)
	}
	return err
}
