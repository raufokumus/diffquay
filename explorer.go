package main

import (
	"encoding/json"
	"errors"
	"fmt"
	o "github.com/getkin/kin-openapi/openapi3"
	"io"
	"mime"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strings"
	"time"
)

type query struct {
	Spec, Path, Target, Method, Body string
	Confirm                          bool
	Params                           map[string]string
}
type endpoint struct {
	Path, Method, Summary string
	Params                []string
	Responses             map[string][]string
}
type verdict struct {
	Status  int
	Millis  int64
	Issues  []string
	Checked bool
}

var placeholder = regexp.MustCompile("[{]([^{}]+)[}]")

func discover(doc *o.T) []endpoint {
	list := []endpoint{}
	for path, item := range doc.Paths.Map() {
		for method, op := range item.Operations() {
			e := endpoint{path, method, op.Summary, []string{}, map[string][]string{}}
			for _, m := range placeholder.FindAllStringSubmatch(path, -1) {
				e.Params = append(e.Params, m[1])
			}
			for code, r := range op.Responses.Map() {
				types := []string{}
				for k := range r.Value.Content {
					types = append(types, k)
				}
				sort.Strings(types)
				e.Responses[code] = types
			}
			list = append(list, e)
		}
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Path+" "+list[i].Method < list[j].Path+" "+list[j].Method })
	return list
}
func probe(doc *o.T, q query) (verdict, error) {
	v := verdict{Issues: []string{}}
	item := doc.Paths.Value(q.Path)
	if q.Method == "" {
		q.Method = "GET"
	}
	if item == nil || item.Operations()[q.Method] == nil || q.Method != "GET" && (!writeMethod(q.Method) || !q.Confirm) {
		return v, errors.New("Invalid operation or unconfirmed write")
	}
	e, err := newEngine(q.Target)
	if err != nil {
		return v, err
	}
	invalid := false
	uri := placeholder.ReplaceAllStringFunc(q.Path, func(s string) string {
		p := q.Params[s[1:len(s)-1]]
		if p == "" || p == "." || p == ".." || strings.ContainsAny(p, "/\\") {
			invalid = true
		}
		return url.PathEscape(p)
	})
	if invalid || !validURI(uri) {
		return v, errors.New("Check the path parameters")
	}
	op := item.Operations()[q.Method]
	if writeMethod(q.Method) {
		if len(q.Body) > limit || !json.Valid([]byte(q.Body)) {
			return v, errors.New("Expected JSON")
		}
		if op.RequestBody != nil {
			media := op.RequestBody.Value.Content.Get("application/json")
			if media == nil {
				return v, errors.New("Expected application/json contract")
			}
			var value any
			if json.Unmarshal([]byte(q.Body), &value) != nil || media.Schema != nil && media.Schema.Value.VisitJSON(value, o.VisitAsRequest()) != nil {
				return v, errors.New("Request body does not match the JSON schema")
			}
		}
	}
	if q.Method == "GET" {
		q.Body = ""
	}
	req, err := http.NewRequest(q.Method, e.target+uri, strings.NewReader(q.Body))
	if err != nil {
		return v, errors.New("Invalid path")
	}
	req.Header.Set("Accept", "application/json")
	if writeMethod(q.Method) {
		req.Header.Set("Content-Type", "application/json")
	}
	start := time.Now()
	res, err := e.client.Do(req)
	if err != nil {
		return v, errors.New("Cannot reach the local API")
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil || len(raw) > limit {
		return v, errors.New("Unreadable response or body over 2 MiB")
	}
	v.Status = res.StatusCode
	v.Millis = time.Since(start).Milliseconds()
	r := op.Responses.Status(v.Status)
	if r == nil {
		r = op.Responses.Default()
	}
	if r == nil {
		v.Issues = append(v.Issues, "Undocumented HTTP status")
		return v, nil
	}
	c := r.Value.Content
	if len(c) == 0 {
		if len(raw) > 0 {
			v.Issues = append(v.Issues, "Expected an empty body")
		} else {
			v.Checked = true
		}
		return v, nil
	}
	mt, _, _ := mime.ParseMediaType(res.Header.Get("Content-Type"))
	media := c.Get(mt)
	if mt == "" || media == nil {
		v.Issues = append(v.Issues, "Unexpected or missing Content-Type")
		return v, nil
	}
	if media.Schema == nil || !(mt == "application/json" || strings.HasSuffix(mt, "+json")) {
		return v, nil
	}
	var value any
	if json.Unmarshal(raw, &value) != nil {
		v.Issues = append(v.Issues, "Expected a valid JSON body")
		return v, nil
	}
	v.Checked = true
	if err := media.Schema.Value.VisitJSON(value, o.VisitAsResponse(), o.MultiErrors()); err != nil {
		var all o.MultiError
		if !errors.As(err, &all) {
			all = o.MultiError{err}
		}
		for _, issue := range all {
			var field *o.SchemaError
			msg := "Response does not match the schema"
			if errors.As(issue, &field) {
				msg = "$"
				for _, k := range field.JSONPointer() {
					msg += "/" + safeKey(k)
				}
				msg += " · " + field.SchemaField
				if field.SchemaField == "type" {
					msg += fmt.Sprintf(" · expected %v, received %s", field.Schema.Type.Slice(), kind(field.Value))
				}
			}
			v.Issues = append(v.Issues, msg)
			if len(v.Issues) == 30 {
				break
			}
		}
	}
	return v, nil
}
func explore() int {
	var q query
	if json.NewDecoder(io.LimitReader(os.Stdin, 8<<20)).Decode(&q) != nil || len(q.Spec) > limit {
		return fail(errors.New("Invalid input"))
	}
	doc, err := parseSpec([]byte(q.Spec))
	if err != nil {
		return fail(err)
	}
	enc := json.NewEncoder(os.Stdout)
	if q.Path == "" {
		err = enc.Encode(map[string]any{"title": doc.Info.Title, "version": doc.Info.Version, "operations": discover(doc)})
	} else {
		result, problem := probe(doc, q)
		if problem != nil {
			return fail(problem)
		}
		err = enc.Encode(result)
	}
	if err != nil {
		return fail(err)
	}
	return 0
}
