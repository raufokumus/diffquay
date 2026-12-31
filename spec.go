package main

import (
	"context"
	"fmt"
	"github.com/getkin/kin-openapi/openapi2"
	"github.com/getkin/kin-openapi/openapi2conv"
	o "github.com/getkin/kin-openapi/openapi3"
	"github.com/oasdiff/yaml"
	"os"
	"regexp"
	"slices"
	"sort"
)

func loadSpec(name string) (doc *o.T, err error) {
	raw, err := os.ReadFile(name)
	if err != nil {
		return nil, err
	}
	return parseSpec(raw)
}
func parseSpec(raw []byte) (doc *o.T, err error) {
	var version struct {
		Swagger string
		OpenAPI string
	}
	if err = yaml.Unmarshal(raw, &version); err != nil {
		return nil, err
	}
	switch {
	case version.Swagger == "2.0" && version.OpenAPI == "":
		var v openapi2.T
		if err = yaml.Unmarshal(raw, &v); err == nil {
			doc, err = openapi2conv.ToV3(&v)
		}
	case regexp.MustCompile("^3[.]0[.][0-9]+$").MatchString(version.OpenAPI) && version.Swagger == "":
		doc, err = o.NewLoader().LoadFromData(raw)
	default:
		return nil, fmt.Errorf("expected Swagger 2.0 or OpenAPI 3.0.x")
	}
	if err != nil {
		return nil, err
	}
	if doc.Paths == nil {
		return nil, fmt.Errorf("missing paths")
	}
	return doc, doc.Validate(context.Background())
}

type findingList []string

func (f *findingList) add(path, msg string) { *f = append(*f, path+"  "+msg) }

type pair struct{ old, new *o.Schema }

func (f *findingList) schema(path string, a, b *o.SchemaRef, input bool, seen map[pair]bool) {
	if a == nil || b == nil {
		if a != b && ((input && a == nil) || (!input && b == nil)) {
			f.add(path, "schema constraint changed")
		}
		return
	}
	x, y := a.Value, b.Value
	key := pair{x, y}
	if x == nil || y == nil || seen[key] {
		return
	}
	seen[key] = true
	defer delete(seen, key)
	if !slices.Equal(x.Type.Slice(), y.Type.Slice()) {
		f.add(path, fmt.Sprintf("type %v -> %v", x.Type.Slice(), y.Type.Slice()))
	}
	if input && x.Nullable && !y.Nullable || !input && !x.Nullable && y.Nullable {
		f.add(path, "nullability changed")
	}
	if input {
		for _, k := range y.Required {
			if !slices.Contains(x.Required, k) {
				f.add(path+"."+k, "now required")
			}
		}
	}
	for k, v := range x.Properties {
		p := path + "." + k
		w, ok := y.Properties[k]
		if !ok {
			f.add(p, "field removed")
			continue
		}
		if !input && slices.Contains(x.Required, k) && !slices.Contains(y.Required, k) {
			f.add(p, "no longer guaranteed")
		}
		f.schema(p, v, w, input, seen)
	}
	f.schema(path+"[]", x.Items, y.Items, input, seen)
}
func (f *findingList) content(path string, a, b o.Content, input bool) {
	for mime, v := range a {
		p := path + " " + mime
		w := b[mime]
		if w == nil {
			f.add(p, "media type removed")
			continue
		}
		f.schema(p, v.Schema, w.Schema, input, map[pair]bool{})
	}
}
func parameters(path *o.PathItem, op *o.Operation) map[string]*o.Parameter {
	out := map[string]*o.Parameter{}
	for _, group := range []o.Parameters{path.Parameters, op.Parameters} {
		for _, r := range group {
			p := r.Value
			out[p.In+" "+p.Name] = p
		}
	}
	return out
}
func compareSpecs(a, b *o.T) findingList {
	var f findingList
	for path, x := range a.Paths.Map() {
		y := b.Paths.Value(path)
		for method, old := range x.Operations() {
			p := method + " " + path
			if y == nil || y.Operations()[method] == nil {
				f.add(p, "operation removed")
				continue
			}
			next := y.Operations()[method]
			prior := parameters(x, old)
			for k, v := range parameters(y, next) {
				u := prior[k]
				if v.Required && (u == nil || !u.Required) {
					f.add(p+" "+k, "now required")
				}
				if u != nil {
					f.schema(p+" "+k, u.Schema, v.Schema, true, map[pair]bool{})
				}
			}
			before, after := old.RequestBody, next.RequestBody
			if after != nil && after.Value.Required && (before == nil || !before.Value.Required) {
				f.add(p, "request body now required")
			}
			if before != nil {
				if after == nil {
					f.add(p, "request body removed")
				} else {
					f.content(p+" request", before.Value.Content, after.Value.Content, true)
				}
			}
			for code, r := range old.Responses.Map() {
				s := next.Responses.Value(code)
				if s == nil {
					f.add(p+" "+code, "response removed")
					continue
				}
				f.content(p+" "+code, r.Value.Content, s.Value.Content, false)
			}
		}
	}
	sort.Strings(f)
	return f
}
func specCommand(args []string) int {
	if len(args) < 1 || len(args) > 2 {
		return fail(fmt.Errorf("usage: diffquay spec BASE [CANDIDATE]"))
	}
	a, err := loadSpec(args[0])
	if err != nil {
		return fail(fmt.Errorf("%s: %w", args[0], err))
	}
	if len(args) == 1 {
		fmt.Printf("Validated %d paths\n", a.Paths.Len())
		return 0
	}
	b, err := loadSpec(args[1])
	if err != nil {
		return fail(fmt.Errorf("%s: %w", args[1], err))
	}
	changes := compareSpecs(a, b)
	for _, s := range changes {
		fmt.Println("BREAK", clean(s))
	}
	fmt.Printf("%d potential breaking changes\n", len(changes))
	if len(changes) > 0 {
		return 1
	}
	return 0
}
