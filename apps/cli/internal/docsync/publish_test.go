package docsync

import (
	"context"
	"crypto/sha256"
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

func TestPublish(t *testing.T) {
	root := t.TempDir()
	path := "guide.md"
	data := "# Guide"
	if err := os.WriteFile(filepath.Join(root, path), []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
	p := Plan{WorkingTree: true, InferredDirectory: true, Files: []Change{
		{Path: "skip.md", Status: "unchanged"},
		{Path: "private.md", Status: "excluded"},
		{Path: "pending.md", Status: "protected"},
		{Path: path, Status: "create", SHA256: fmt.Sprintf("%x", sha256.Sum256([]byte(data)))},
		{Path: "old.md", Status: "missing"},
	}}
	var sent []Publication
	send := func(_ context.Context, req Publication) (Receipt, error) {
		sent = append(sent, req)
		return Receipt{DocumentID: "doc"}, nil
	}
	sources := []Source{{Path: "old.md", State: "synced"}}
	if err := p.Publish(t.Context(), root, sources, send); err == nil || len(sent) != 0 {
		t.Fatal("published without configuration")
	}
	p.InferredDirectory = false
	if err := p.Publish(t.Context(), root, sources, send); err != nil {
		t.Fatal(err)
	}
	if len(sent) != 2 || sent[0].Expected != nil || *sent[0].Markdown != data || !sent[0].WorkingTree ||
		sent[1].State != "missing" || sent[1].Markdown != nil || *sent[1].Expected != sources[0] || p.Files[3].DocumentID != "doc" {
		t.Fatalf("%+v", sent)
	}
	if err := os.WriteFile(filepath.Join(root, path), []byte("changed"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := p.Publish(t.Context(), root, sources, send); err == nil || len(sent) != 3 || sent[2].Path != "old.md" {
		t.Fatal("published changed bytes or skipped another file")
	}
}
