package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

const limit = 2 << 20

type sample struct {
	URI    string          `json:"uri"`
	Status int             `json:"status"`
	Shape  json.RawMessage `json:"shape,omitempty"`
	Millis int64           `json:"ms"`
}
type engine struct {
	target string
	client *http.Client
	out    io.Writer
	mu     sync.Mutex
}

func local(addr string) bool {
	host, _, err := net.SplitHostPort(addr)
	return err == nil && net.ParseIP(host).IsLoopback()
}
func newEngine(target string) (*engine, error) {
	u, err := url.Parse(target)
	if err != nil || u.Scheme != "http" || u.User != nil || u.Port() == "" || (u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" || u.ForceQuery {
		return nil, errors.New("expected http://127.0.0.1:PORT")
	}
	if u.Hostname() == "localhost" {
		u.Host = net.JoinHostPort("127.0.0.1", u.Port())
	}
	if !local(u.Host) {
		return nil, errors.New("only loopback targets allowed")
	}
	return &engine{target: "http://" + u.Host, client: &http.Client{Transport: &http.Transport{MaxConnsPerHost: 16}, Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}, nil
}

// Retain JSON types and keys without storing scalar values.
func shape(v any) any {
	switch x := v.(type) {
	case map[string]any:
		for k, val := range x {
			x[k] = shape(val)
		}
	case []any:
		for i, val := range x {
			x[i] = shape(val)
		}
	case string:
		return ""
	case float64:
		return 0
	case bool:
		return false
	}
	return v
}
func validURI(uri string) bool {
	_, err := url.ParseRequestURI(uri)
	return err == nil && strings.HasPrefix(uri, "/") && !strings.HasPrefix(uri, "//") && !strings.ContainsAny(uri, "?#\\")
}
func (e *engine) fetch(uri string) (sample, []byte, error) {
	s := sample{URI: uri}
	if !validURI(uri) {
		return s, nil, errors.New("expected a local path without query parameters")
	}
	start := time.Now()
	req, err := http.NewRequest("GET", e.target+uri, nil)
	if err != nil {
		return s, nil, errors.New("invalid request")
	}
	req.Header.Set("Accept", "application/json")
	res, err := e.client.Do(req)
	if err != nil {
		return s, nil, errors.New("target request failed")
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil || len(body) > limit {
		return s, nil, errors.New("response unreadable or over 2 MiB")
	}
	s.Millis = time.Since(start).Milliseconds()
	s.Status = res.StatusCode
	var v any
	if len(body) > 0 {
		if json.Unmarshal(body, &v) != nil {
			return s, nil, errors.New("expected JSON or empty response")
		}
		s.Shape, err = json.Marshal(shape(v))
	}
	return s, body, err
}
func (e *engine) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != "GET" {
		w.Header().Set("Allow", "GET")
		http.Error(w, "GET only", 405)
		return
	}
	if r.ContentLength != 0 || !validURI(r.RequestURI) {
		http.Error(w, "expected path without body or query", 400)
		return
	}
	if r.Header.Get("Origin") != "" || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
		http.Error(w, "use a local CLI client", 403)
		return
	}
	s, body, err := e.fetch(r.RequestURI)
	if err != nil {
		http.Error(w, err.Error(), 502)
		return
	}
	e.mu.Lock()
	err = json.NewEncoder(e.out).Encode(s)
	e.mu.Unlock()
	if err != nil {
		http.Error(w, "cannot save recording", 500)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(s.Status)
	w.Write(body)
	fmt.Printf("%s  %3d  %6dms  GET %s\n", paint(os.Stdout, "36", "SAVED"), s.Status, s.Millis, clean(s.URI))
}
func changes(a, b sample) ([]string, error) {
	var diff []string
	if a.Status != b.Status {
		diff = append(diff, fmt.Sprintf("HTTP %d -> %d", a.Status, b.Status))
	}
	var x, y any
	if len(a.Shape) > 0 && json.Unmarshal(a.Shape, &x) != nil {
		return nil, errors.New("invalid baseline")
	}
	if len(b.Shape) > 0 && json.Unmarshal(b.Shape, &y) != nil {
		return nil, errors.New("invalid response")
	}
	if (len(a.Shape) == 0) != (len(b.Shape) == 0) {
		diff = append(diff, "response body presence changed")
	} else {
		diff = append(diff, compare("$", x, y)...)
	}
	return diff, nil
}
func fail(err error) int {
	fmt.Fprintln(os.Stderr, paint(os.Stderr, "31", "ERROR"), clean(err.Error()))
	return 2
}
func (e *engine) replay(in io.Reader, out io.Writer) int {
	scan := bufio.NewScanner(in)
	scan.Buffer(nil, 16<<20)
	count, changed := 0, 0
	for scan.Scan() {
		count++
		var old sample
		if json.Unmarshal(scan.Bytes(), &old) != nil || old.Status < 200 || old.Status > 599 || !validURI(old.URI) {
			return fail(fmt.Errorf("invalid recording at line %d", count))
		}
		now, _, err := e.fetch(old.URI)
		if err != nil {
			return fail(fmt.Errorf("line %d: %w", count, err))
		}
		diff, err := changes(old, now)
		if err != nil {
			return fail(err)
		}
		label := "PASS   "
		color := "32"
		if len(diff) > 0 {
			label = "CHANGED"
			color = "33"
		}
		if out == os.Stdout {
			label = paint(os.Stdout, color, label)
		}
		fmt.Fprintf(out, "%s  GET %q  HTTP %d  %dms -> %dms\n", label, old.URI, now.Status, old.Millis, now.Millis)
		if len(diff) > 0 {
			changed++
		}
		for _, d := range diff {
			fmt.Fprintln(out, "        ", clean(d))
		}
	}
	if err := scan.Err(); err != nil {
		return fail(err)
	}
	if count == 0 {
		return fail(errors.New("empty recording"))
	}
	fmt.Fprintf(out, "%d replayed, %d changed\n", count, changed)
	if changed > 0 {
		return 1
	}
	return 0
}
func httpCommand(args []string) int {
	cmd := args[0]
	f := flag.NewFlagSet(cmd, flag.ContinueOnError)
	path := f.String("db", "diffquay.db", "SQLite history path")
	var target, file, listen string
	var id int64
	if cmd != "history" {
		f.StringVar(&target, "target", "", "local HTTP origin")
		f.StringVar(&file, "file", "", "use JSONL instead of SQLite")
	}
	if cmd == "record" {
		f.StringVar(&listen, "listen", "127.0.0.1:8787", "local recorder address")
	} else {
		f.Int64Var(&id, "session", 0, "session ID")
	}
	if err := f.Parse(args[1:]); err != nil {
		if err == flag.ErrHelp {
			return 0
		}
		return 2
	}
	if f.NArg() != 0 || id < 0 || file != "" && id != 0 {
		return fail(errors.New("check arguments with --help"))
	}
	if cmd == "history" {
		db, err := openStore(*path)
		if err != nil {
			return fail(err)
		}
		defer db.Close()
		if err = list(db, id); err != nil {
			return fail(err)
		}
		return 0
	}
	e, err := newEngine(target)
	if err != nil {
		return fail(err)
	}
	if cmd == "replay" {
		if file != "" {
			in, err := os.Open(file)
			if err != nil {
				return fail(err)
			}
			defer in.Close()
			title("Replay  " + clean(file) + " -> " + e.target)
			return e.replay(in, os.Stdout)
		}
		db, err := openStore(*path)
		if err != nil {
			return fail(err)
		}
		defer db.Close()
		in, err := baseline(db, id)
		if err != nil {
			return fail(err)
		}
		title(fmt.Sprintf("Replay  #%d -> %s", in.session, e.target))
		return e.replay(in, os.Stdout)
	}
	if !local(listen) || e.target == "http://"+listen {
		return fail(errors.New("use a separate loopback listener"))
	}
	ln, err := net.Listen("tcp", listen)
	if err != nil {
		return fail(err)
	}
	defer ln.Close()
	if file != "" {
		out, err := os.OpenFile(file, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return fail(err)
		}
		defer out.Close()
		e.out = out
	} else {
		db, err := openStore(*path)
		if err != nil {
			return fail(err)
		}
		defer db.Close()
		c, err := startSession(db, e.target)
		if err != nil {
			return fail(err)
		}
		e.out = c
		file = fmt.Sprintf("%s  /  session #%d", *path, c.id)
	}
	title("Recording  " + clean(file))
	fmt.Printf("  Proxy   http://%s -> %s\n  Stop    Ctrl+C\n\n", ln.Addr(), e.target)
	server := http.Server{Handler: e, ReadTimeout: 5 * time.Second, WriteTimeout: 15 * time.Second, IdleTimeout: 30 * time.Second}
	return fail(server.Serve(ln))
}
