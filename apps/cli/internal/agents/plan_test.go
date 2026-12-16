package agents

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTeamInstructions(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "AGENTS.md")
	original := "# Team\r\nKeep this"
	if err := os.WriteFile(path, []byte(original), 0640); err != nil {
		t.Fatal(err)
	}
	plan := func() []Change {
		files, err := Plan(root, []string{"generic", "codex", "claude"})
		if err != nil {
			t.Fatal(err)
		}
		return files
	}
	if err := Apply(root, plan()); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil || !strings.HasPrefix(string(data), original+"\r\n\r\n") || strings.Count(string(data), start) != 1 {
		t.Fatal("team content lost")
	}
	for _, c := range plan() {
		if c.Action != "unchanged" {
			t.Fatal(c.Path)
		}
	}
	edited := strings.Replace(string(data), "## DocEnv", "## Local", 1) + "More rules"
	if err := os.WriteFile(path, []byte(edited), 0640); err != nil {
		t.Fatal(err)
	}
	files := plan()
	var conflicts int
	for _, c := range files {
		if c.Action == "conflict" {
			conflicts++
		}
	}
	if conflicts != 1 {
		t.Fatal("expected a single conflict")
	}
	if err := Apply(root, files); err != nil {
		t.Fatal(err)
	}
	after, err := os.ReadFile(path)
	if err != nil || string(after) != string(data)+"More rules" {
		t.Fatal("lost surrounding rules")
	}
}

func TestUnsafePathsAndStalePreview(t *testing.T) {
	root := t.TempDir()
	files, err := Plan(root, []string{"codex"})
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "AGENTS.md")
	if err = os.WriteFile(path, []byte(start), 0600); err != nil {
		t.Fatal(err)
	}
	if Apply(root, files) == nil {
		t.Fatal("accepted stale preview")
	}
	if _, err = os.Stat(filepath.Join(root, ".docenv")); !os.IsNotExist(err) {
		t.Fatal("partial install")
	}
	if _, err = Plan(root, []string{"codex"}); err == nil {
		t.Fatal("accepted broken markers")
	}
	if err = os.Symlink(t.TempDir(), filepath.Join(root, ".claude")); err != nil {
		t.Skip(err)
	}
	if _, err = Plan(root, []string{"claude"}); err == nil {
		t.Fatal("followed symlink")
	}
}
