package docsync

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// The API test reads the same cases, so the local check and server agree.
func TestProblem(t *testing.T) {
	data, err := os.ReadFile("testdata/markdown.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Name, Markdown string
		Line           int // Zero is accepted. A negative line has no position.
	}
	if err := json.Unmarshal(data, &cases); err != nil || len(cases) == 0 {
		t.Fatal(err)
	}
	for _, c := range cases {
		got := problem([]byte(c.Markdown))
		if (got == "") != (c.Line == 0) || c.Line > 0 && !strings.HasPrefix(got, fmt.Sprintf("line %d: ", c.Line)) {
			t.Errorf("%s: %q, want line %d", c.Name, got, c.Line)
		}
	}
	if problem([]byte("a\xff")) == "" || problem([]byte("a\x00")) == "" {
		t.Error("accepted a binary file")
	}
}

func TestPublishContinues(t *testing.T) {
	root := t.TempDir()
	var sources []Source
	for name, body := range map[string]string{"a.md": "- [ ] task", "b.md": "good", "c.md": "bad\xff", "d.md": "late", "e.md": "- [ ] accepted"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	plan := func() Plan {
		p := Plan{WorkingTree: true, Counts: map[string]int{"create": 5}}
		for _, name := range []string{"a.md", "b.md", "c.md", "d.md", "e.md"} {
			data, err := os.ReadFile(filepath.Join(root, name))
			if err != nil {
				t.Fatal(err)
			}
			p.Files = append(p.Files, Change{Path: name, Status: "create", SHA256: fmt.Sprintf("%x", sha256.Sum256(data)), Problem: problem(data)})
		}
		return p
	}
	statuses := func(p Plan) (all []string) {
		for _, f := range p.Files {
			all = append(all, f.Status)
		}
		return all
	}
	p := plan()
	err := p.Publish(t.Context(), root, sources, func(_ context.Context, r Publication) (Receipt, error) {
		if r.Path == "a.md" {
			return Receipt{}, RejectedMarkdown
		}
		return Receipt{DocumentID: r.Path}, nil
	})
	if err == nil || !strings.Contains(err.Error(), `"a.md", "c.md"`) || strings.Contains(err.Error(), "b.md") {
		t.Fatal(err)
	}
	if got := statuses(p); !reflect.DeepEqual(got, []string{"failed", "create", "failed", "create", "create"}) || !reflect.DeepEqual(p.Counts, map[string]int{"create": 3, "failed": 2}) {
		t.Fatal(got, p.Counts)
	}
	if !strings.HasPrefix(p.Files[0].Problem, "line 1: checkbox") || p.Files[1].DocumentID != "b.md" || p.Files[4].Problem != "" {
		t.Fatalf("%+v", p.Files)
	}

	// A lost connection affects every file, so stop and say what was not sent.
	p, sent := plan(), 0
	offline := errors.New("offline")
	err = p.Publish(t.Context(), root, sources, func(context.Context, Publication) (Receipt, error) {
		if sent++; sent == 2 {
			return Receipt{}, offline
		}
		return Receipt{DocumentID: "doc"}, nil
	})
	if !errors.Is(err, offline) || sent != 2 || !reflect.DeepEqual(statuses(p), []string{"create", "failed", "not sent", "not sent", "not sent"}) {
		t.Fatal(err, sent, statuses(p))
	}
}
