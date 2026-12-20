package docsync

import (
	"crypto/sha256"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
	"github.com/akm-2112/DocEnv/apps/cli/internal/repository"
)

func TestPreview(t *testing.T) {
	dir := t.TempDir()
	git := func(args ...string) string {
		t.Helper()
		out, err := repository.Git(t.Context(), dir, args...).CombinedOutput()
		if err != nil {
			t.Fatalf("%v: %s", err, out)
		}
		return string(out)
	}
	write := func(name, content string) {
		dest := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(dest), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(dest, []byte(content), 0644); err != nil {
			t.Fatal(err)
		}
	}
	git("init", "-q", "--template=")
	write("docs/test file.md", "original")
	write("docs/new.md", "moved")
	write("README.md", "root")
	write("docs/skip.png", "image")
	write("docs/nested/private.md", "private")
	write("docs/nested/public.md", "public")
	write("docs/nested/.gitignore", "*.md\n!public.md\n")
	write("docs/draft.md", "draft")
	write(".gitignore", "!docs/draft.md\n")
	write(".docenvignore", "docs/draft.md\n!docs/nested/private.md\n")
	if err := os.Symlink("new.md", filepath.Join(dir, "docs/link.md")); err != nil {
		t.Fatal(err)
	}
	git("add", "-f", ".")
	git("-c", "user.name=Trial", "-c", "user.email=trial@example.org", "-c", "commit.gpgsign=false", "commit", "-qm", "fixture")
	write("docs/test file.md", "staged")
	git("add", "docs/test file.md")
	write("docs/test file.md", "disk")
	write("docs/local.md", "untracked")
	write(".docenvignore", "README.md\n")
	before := git("status", "--porcelain")
	src := func(name, body string) Source {
		hash := fmt.Sprintf("%x", sha256.Sum256([]byte(body)))
		return Source{Path: name, PublishedHash: hash, GitHash: hash, State: "synced"}
	}
	old := src("docs/test file.md", "original")
	sources := []Source{old, src("docs/old.md", "moved"), src("docs/draft.md", "draft")}
	head, err := Preview(t.Context(), dir, nil, false, sources)
	if err != nil {
		t.Fatal(err)
	}
	if !head.InferredDirectory || head.Commit+"\n" != git("rev-parse", "HEAD") || !reflect.DeepEqual(head.Counts, map[string]int{"pause": 1, "excluded": 1, "create": 2, "missing": 1, "unchanged": 1}) || !reflect.DeepEqual(head.Files[4].PossibleMoves, []string{"docs/new.md"}) {
		t.Fatalf("%+v", head)
	}
	cfg := &config.Sync{Directory: "docs", IncludeReadme: true}
	disk, err := Preview(t.Context(), dir, cfg, true, sources)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(disk.Counts, map[string]int{"unchanged": 1, "create": 3, "missing": 1, "excluded": 2, "update": 1}) || disk.Files[len(disk.Files)-1].SHA256 != src("", "disk").PublishedHash {
		t.Fatalf("%+v", disk)
	}
	if git("status", "--porcelain") != before {
		t.Fatal("preview changed worktree")
	}
	if _, err := Preview(t.Context(), dir, cfg, true, []Source{{Path: "../escape.md"}}); err == nil {
		t.Fatal("accepted invalid mapping")
	}
}

func TestProtection(t *testing.T) {
	s := Source{Path: "docs/test.md", PublishedHash: "published", GitHash: "old", State: "synced"}
	for hash, want := range map[string]string{"published": "confirm", "old": "protected", "new": "conflict", "": "conflict"} {
		if got := compare(s, hash, false, false); got != want {
			t.Errorf("%q: %s", hash, got)
		}
	}
	s.GitHash = ""
	if compare(s, "", false, false) != "protected" {
		t.Fatal("untracked publication should survive")
	}
	s.GitHash = s.PublishedHash
	s.State = "paused"
	if compare(s, s.PublishedHash, false, false) != "resume" {
		t.Fatal("expected resume")
	}
}

func TestRefresh(t *testing.T) {
	s := Source{Path: "diagram.md", State: "synced", PublishedHash: "same", GitHash: "same", Refresh: true}
	if compare(s, "same", false, false) != "update" || compare(s, "same", false, true) != "pause" {
		t.Fatal("refresh should apply only to included files")
	}
	s.PublishedHash = "pending"
	if compare(s, "same", false, false) != "protected" || compare(s, "new", false, false) != "conflict" {
		t.Fatal("refresh bypassed pending publication protections")
	}
}
