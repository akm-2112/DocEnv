package command_test

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestStatus(t *testing.T) {
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := exec.Command("git", "init", "-q", root).Run(); err != nil {
		t.Fatal(err)
	}
	nested := filepath.Join(root, "apps", "api")
	if err := os.MkdirAll(nested, 0755); err != nil {
		t.Fatal(err)
	}
	old, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(nested); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := os.Chdir(old); err != nil {
			t.Error(err)
		}
	})

	checkJSON := func(configured bool) {
		t.Helper()
		got, err := run(t, "status", "--json")
		if err != nil {
			t.Fatal(err)
		}
		var result struct {
			Root       string
			Configured *bool
			Config     *struct{ ProjectID string }
		}
		if err := json.Unmarshal([]byte(got), &result); err != nil {
			t.Fatal(err)
		}
		if result.Root != root || result.Configured == nil || *result.Configured != configured ||
			(result.Config != nil) != configured || configured && result.Config.ProjectID != "booking" {
			t.Fatalf("unexpected status: %s", got)
		}
	}
	checkJSON(false)
	if got, err := run(t, "status"); err != nil || !strings.Contains(got, "Not configured") {
		t.Fatal(got, err)
	}
	dir := filepath.Join(root, ".docenv")
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatal("status created settings")
	}
	if err := os.Mkdir(dir, 0755); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(dir, "config.json")
	data := `{"version":1,"server":"https://docs.example.com","projectId":"booking","repositoryId":"api",
 "relatedProjects":["payments"],"sync":{"directory":"docs","branch":"main"},"documentation":{"updateMode":"manual"}}`
	if err := os.WriteFile(file, []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
	checkJSON(true)
	got, err := run(t, "status")
	if err != nil {
		t.Fatal(err)
	}
	for _, part := range []string{root, "https://docs.example.com", "booking", "api", "payments", "docs", "main", "manual"} {
		if !strings.Contains(got, part) {
			t.Errorf("missing %q in %q", part, got)
		}
	}
	if err := os.WriteFile(file, []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{{"status"}, {"status", "--json"}, {"status", "extra"}} {
		if got, err := run(t, args...); err == nil || got != "" {
			t.Fatalf("expected failure for %v, got %q, %v", args, got, err)
		}
	}
}
