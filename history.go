package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	_ "modernc.org/sqlite"
	"os"
	"strconv"
	"strings"
)

func paint(f *os.File, code, s string) string {
	st, err := f.Stat()
	if _, off := os.LookupEnv("NO_COLOR"); off || err != nil || st.Mode()&os.ModeCharDevice == 0 || os.Getenv("TERM") == "dumb" {
		return s
	}
	return "\033[" + code + "m" + s + "\033[0m"
}
func clean(s string) string { q := strconv.Quote(s); return q[1 : len(q)-1] }
func title(s string)        { fmt.Println(paint(os.Stdout, "1;36", "DIFFQUAY"), " / ", s) }
func help() {
	title("API response testing")
	fmt.Print(`
  record   --target http://localhost:3000   Capture GET, add --allow-writes for JSON writes
  history                                   Browse recording sessions
  history  --session 3                      Inspect requests
  replay   --target http://localhost:4000   Compare latest nonempty session
  replay   --target URL --session 3         Compare a selected session

  --strict     Replay also checks added keys and array lengths
  --ignore /path  Exclude a JSON Pointer subtree in replay or report (repeatable)
  --db PATH    SQLite history (default diffquay.db)
  --file PATH  Use JSONL instead for record or replay
  NO_COLOR     Disable terminal colors via environment

  report DB REQUEST_ID TARGET               Replay GET, or append --write METHOD with JSON on stdin
  spec BASE [CANDIDATE]                     Validate or compare API contracts
  diff [--strict] [--ignore /path] [--json] BEFORE AFTER   Compare JSON structure
  diff --batch [--profile FILE] [--json] BEFORE AFTER      Compare snapshot directories
    [--policy FILE] [--preview]                            Apply or inspect per-endpoint rules
    [--allow-changes path.json=N] [--junit FILE]           Set file limits and export test cases
  Offline      diffquay before.json after.json
  Help         diffquay <command> --help
`)
}

func openStore(path string) (*sql.DB, error) {
	if path == "" || strings.ContainsAny(path, "?#") || strings.HasPrefix(path, "file:") {
		return nil, errors.New("expected SQLite file path")
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, request_id INTEGER NOT NULL, target TEXT NOT NULL, changed INTEGER NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP, payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY, started TEXT DEFAULT CURRENT_TIMESTAMP,target TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, session_id INTEGER NOT NULL REFERENCES sessions(id), recorded TEXT DEFAULT CURRENT_TIMESTAMP, payload TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS request_order ON requests(session_id,id);`)
	if err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}

type capture struct {
	db *sql.DB
	id int64
}

func startSession(db *sql.DB, target string) (capture, error) {
	r, err := db.Exec("INSERT INTO sessions(target) VALUES(?)", target)
	if err != nil {
		return capture{}, err
	}
	id, err := r.LastInsertId()
	return capture{db, id}, err
}
func (c capture) Write(p []byte) (int, error) {
	_, err := c.db.Exec("INSERT INTO requests(session_id,payload) VALUES(?,?)", c.id, string(p))
	if err != nil {
		return 0, err
	}
	return len(p), nil
}
func list(db *sql.DB, id int64) error {
	if id == 0 {
		rows, err := db.Query(`SELECT s.id,s.started,s.target,count(r.id) FROM sessions s LEFT JOIN requests r ON s.id=r.session_id GROUP BY s.id ORDER BY s.id DESC`)
		if err != nil {
			return err
		}
		defer rows.Close()
		title("Recording history")
		fmt.Printf("%-6s %-21s %8s   %s\n", "ID", "STARTED UTC", "REQUESTS", "TARGET")
		n := 0
		for rows.Next() {
			var i, count int64
			var ts, target string
			if err := rows.Scan(&i, &ts, &target, &count); err != nil {
				return err
			}
			fmt.Printf("%-6d %-21s %8d   %s\n", i, clean(ts), count, clean(target))
			n++
		}
		if n == 0 {
			fmt.Println("No sessions yet. Run diffquay record --target http://localhost:3000")
		}
		return rows.Err()
	}
	var target string
	if err := db.QueryRow("SELECT target FROM sessions WHERE id=?", id).Scan(&target); err != nil {
		return fmt.Errorf("session %d: %w", id, err)
	}
	title(fmt.Sprintf("Session #%d  %s", id, clean(target)))
	rows, err := db.Query("SELECT recorded,payload FROM requests WHERE session_id=? ORDER BY id", id)
	if err != nil {
		return err
	}
	defer rows.Close()
	fmt.Printf("%-21s %6s %9s   %s\n", "RECORDED UTC", "HTTP", "TIME", "PATH")
	for rows.Next() {
		var ts, p string
		var s sample
		if err := rows.Scan(&ts, &p); err != nil {
			return err
		}
		if err := json.Unmarshal([]byte(p), &s); err != nil {
			return err
		}
		fmt.Printf("%-21s %6d %7dms   %s\n", clean(ts), s.Status, s.Millis, s.verb()+" "+clean(s.URI))
	}
	return rows.Err()
}

// Snapshot the last request ID before replay. Release database locks before network calls.
type sessionReader struct {
	db                 *sql.DB
	session, last, end int64
	remaining          string
}

func baseline(db *sql.DB, id int64) (*sessionReader, error) {
	if id == 0 {
		if err := db.QueryRow("SELECT coalesce(max(session_id),0) FROM requests").Scan(&id); err != nil {
			return nil, err
		}
	}
	r := &sessionReader{db: db, session: id}
	if err := db.QueryRow("SELECT coalesce(max(id),0) FROM requests WHERE session_id=?", id).Scan(&r.end); err != nil {
		return nil, err
	}
	if r.end == 0 {
		return nil, errors.New("no requests found, check diffquay history or specify --file for JSONL")
	}
	return r, nil
}
func (r *sessionReader) Read(p []byte) (int, error) {
	if r.remaining == "" {
		if r.last >= r.end {
			return 0, io.EOF
		}
		err := r.db.QueryRow("SELECT id,payload FROM requests WHERE session_id=? AND id>? AND id<=? ORDER BY id LIMIT 1", r.session, r.last, r.end).Scan(&r.last, &r.remaining)
		if err != nil {
			return 0, err
		}
		r.remaining = strings.TrimSpace(r.remaining) + "\n"
	}
	n := copy(p, r.remaining)
	r.remaining = r.remaining[n:]
	return n, nil
}
