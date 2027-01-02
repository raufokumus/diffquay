package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"sort"
	"strconv"
	"strings"
)

type ruleSnapshot struct {
	Strict bool     `json:"strict"`
	Ignore []string `json:"ignore"`
}

func (p policy) snapshot() ruleSnapshot {
	paths := make([]string, 0, len(p.ignored))
	for path := range p.ignored {
		paths = append(paths, strings.TrimPrefix(path, "$"))
	}
	sort.Strings(paths)
	return ruleSnapshot{p.strict, paths}
}

type report struct {
	Rules   ruleSnapshot `json:"rules"`
	Before  sample       `json:"before"`
	After   sample       `json:"after"`
	Changes []string     `json:"changes"`
}

func saveReplay(db *sql.DB, id int64, e *engine) (int64, error) {
	var raw string
	if err := db.QueryRow("SELECT payload FROM requests WHERE id=?", id).Scan(&raw); err != nil {
		return 0, err
	}
	var r report
	if json.Unmarshal([]byte(raw), &r.Before) != nil || r.Before.Status < 200 || r.Before.Status > 599 {
		return 0, errors.New("invalid recording")
	}
	var err error
	r.After, _, err = e.repeat(r.Before)
	if err != nil {
		return 0, err
	}
	r.Rules = e.rules.snapshot()
	r.Changes, err = e.rules.changes(r.Before, r.After)
	if err != nil {
		return 0, err
	}
	payload, err := json.Marshal(r)
	if err != nil {
		return 0, err
	}
	result, err := db.Exec("INSERT INTO reports(request_id,target,changed,payload) VALUES(?,?,?,?)", id, e.target, len(r.Changes), string(payload))
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}
func reportCommand(args []string) int {
	if len(args) == 2 && args[0] == "--portable" {
		if err := portableReport(args[1], os.Stdin, os.Stdout); err != nil {
			return fail(err)
		}
		return 0
	}
	if len(args) < 3 {
		return fail(errors.New("usage: diffquay report DB REQUEST_ID TARGET [--strict] [--ignore /path] [--write METHOD]"))
	}
	id, err := strconv.ParseInt(args[1], 10, 64)
	if err != nil || id < 1 {
		return fail(errors.New("invalid request ID"))
	}
	e, err := newEngine(args[2])
	if err != nil {
		return fail(err)
	}
	flags := flag.NewFlagSet("report", flag.ContinueOnError)
	e.rules.bind(flags)
	flags.Func("write", "confirmed method", func(s string) error {
		if !writeMethod(s) || e.writeVerb != "" {
			return errors.New("expected one POST, PUT or PATCH")
		}
		e.writeVerb = s
		return nil
	})
	if err := flags.Parse(args[3:]); err != nil {
		return 2
	}
	if flags.NArg() != 0 {
		return fail(errors.New("unexpected report arguments"))
	}
	if e.writeVerb != "" {
		e.replacement, err = readPayload(os.Stdin)
		if err != nil {
			return fail(err)
		}
	}
	db, err := openStore(args[0])
	if err != nil {
		return fail(err)
	}
	defer db.Close()
	saved, err := saveReplay(db, id, e)
	if err != nil {
		return fail(err)
	}
	fmt.Println(saved)
	return 0
}

// portableReport handles one validated GET and returns only comparison metrics.
func portableReport(target string, in io.Reader, out io.Writer) error {
	e, err := newEngine(target)
	if err != nil {
		return err
	}
	const max = 2 << 20
	raw, err := io.ReadAll(io.LimitReader(in, max+1))
	var input struct {
		Before sample          `json:"before"`
		Rules  json.RawMessage `json:"rules"`
	}
	if err != nil || len(raw) > max || json.Unmarshal(raw, &input) != nil || input.Before.Method != "GET" || input.Before.Status < 200 || input.Before.Status > 599 || !validURI(input.Before.URI) {
		return errors.New("invalid portable recording")
	}
	config, err := endpointRules(input.Rules, endpointPolicy{})
	if err != nil {
		return err
	}
	after, _, err := e.repeat(input.Before)
	if err != nil {
		return errors.New("portable replay failed")
	}
	changes, err := config.rules.changes(input.Before, after)
	if err != nil {
		return err
	}
	return json.NewEncoder(out).Encode(map[string]any{"status": after.Status, "ms": after.Millis, "changed": len(changes)})
}
