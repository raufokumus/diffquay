package main

import (
	"bytes"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func TestHistory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "history.db")
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, `{"field":"private"}`) }))
	defer api.Close()
	e, err := newEngine(api.URL)
	if err != nil {
		t.Fatal(err)
	}
	db, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	c, err := startSession(db, e.target)
	if err != nil {
		t.Fatal(err)
	}
	e.out = c
	proxy := httptest.NewServer(e)
	defer proxy.Close()
	send := func(uri string) {
		res, err := http.Get(proxy.URL + uri)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != 200 {
			t.Fatal(res.Status)
		}
	}
	send("/first")
	snapshot, err := baseline(db, c.id)
	if err != nil {
		t.Fatal(err)
	}
	send("/second")
	var out bytes.Buffer
	if e.replay(snapshot, &out) != 0 || strings.Contains(out.String(), "second") {
		t.Fatal(out.String())
	}
	if _, err = startSession(db, e.target); err != nil {
		t.Fatal(err)
	}
	db.Close()
	reopened, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	latest, err := baseline(reopened, 0)
	if err != nil {
		t.Fatal(err)
	}
	out.Reset()
	if e.replay(latest, &out) != 0 || !strings.Contains(out.String(), "2 replayed, 0 changed") {
		t.Fatal(out.String())
	}
	for _, id := range []int64{0, c.id} {
		if err := list(reopened, id); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = baseline(reopened, 999); err == nil {
		t.Fatal("missing session accepted")
	}
	var count int
	if err = reopened.QueryRow("SELECT count(*) FROM requests WHERE payload LIKE '%private%'").Scan(&count); err != nil || count != 0 {
		t.Fatal(err, count)
	}
}
