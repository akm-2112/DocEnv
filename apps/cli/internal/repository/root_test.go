package repository

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func git(t *testing.T, dir string, args ...string) {
	t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git %v: %s (%v)", args, output, err)
	}
}

func TestRoot(t *testing.T) {
	base, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("GIT_CEILING_DIRECTORIES", filepath.Dir(base))
	if _, err := Root(base); err == nil {
		t.Fatal("found a repository outside Git")
	}
	repo := filepath.Join(base, "booking api")
	nested := filepath.Join(repo, "docs", "nested")
	if err := os.MkdirAll(nested, 0755); err != nil {
		t.Fatal(err)
	}
	git(t, repo, "init", "-q")
	check := func(dir, want string) {
		t.Helper()
		got, err := Root(dir)
		if err != nil || got != want {
			t.Fatalf("Root(%q) = %q, %v, want %q", dir, got, err, want)
		}
	}
	check(nested, repo)
	git(t, repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", "commit", "--allow-empty", "-qm", "initial")
	linked := filepath.Join(base, "linked")
	git(t, repo, "-c", "core.hooksPath=/dev/null", "worktree", "add", "--detach", linked)
	check(linked, linked)
	git(t, nested, "init", "-q")
	t.Setenv("GIT_DIR", filepath.Join(repo, ".git"))
	t.Setenv("GIT_WORK_TREE", repo)
	check(nested, nested)
}
