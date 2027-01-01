package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strconv"
)

type report struct {
	Before  sample   `json:"before"`
	After   sample   `json:"after"`
	Changes []string `json:"changes"`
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
	r.Changes, err = changes(r.Before, r.After)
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
	if len(args) != 3 && !(len(args) == 5 && args[3] == "--write" && writeMethod(args[4])) {
		return fail(errors.New("usage: diffquay report DB REQUEST_ID TARGET"))
	}
	id, err := strconv.ParseInt(args[1], 10, 64)
	if err != nil || id < 1 {
		return fail(errors.New("invalid request ID"))
	}
	e, err := newEngine(args[2])
	if err != nil {
		return fail(err)
	}
	if len(args) == 5 {
		e.writeVerb = args[4]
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
