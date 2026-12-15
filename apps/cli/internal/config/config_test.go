package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const minimal = `{"version":1,"server":"https://docs.example.com","projectId":"booking","repositoryId":"booking-api"}`

func write(t *testing.T, root, data string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(root, ".docenv"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, Path), []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
}

func TestLoad(t *testing.T) {
	root := t.TempDir()
	if c, err := Load(root); c != nil || err != nil {
		t.Fatalf("missing file: %v %v", c, err)
	}
	write(t, root, minimal)
	c, err := Load(root)
	if err != nil || c.ProjectID != "booking" || c.Sync != nil || c.Documentation != nil {
		t.Fatalf("minimal: %v %v", c, err)
	}
	write(t, root, `{"version":1,"server":"http://127.0.0.1:3000","projectId":"booking","repositoryId":"api",
 "relatedProjects":["payments"],"sync":{"directory":"docs/api","branch":"release/main","includeReadme":true},
 "documentation":{"updateMode":"manual"}}`)
	c, err = Load(root)
	if err != nil || c.Documentation.UpdateMode != "manual" || !c.Sync.IncludeReadme || c.RelatedProjects[0] != "payments" {
		t.Fatalf("full: %v %v", c, err)
	}
}

func TestInvalid(t *testing.T) {
	root := t.TempDir()
	for _, data := range []string{
		"", minimal + "{}", "null", strings.Repeat(" ", 1<<20) + minimal,
		strings.Replace(minimal, "1", "2", 1), strings.Replace(minimal, "booking", " ", 1),
		strings.Replace(minimal, "https://", "file://", 1), strings.Replace(minimal, "https://", "https://user:SECRET@", 1),
		strings.Replace(minimal, ".com", ".com:65536", 1), strings.Replace(minimal, ".com", ".com?token=SECRET", 1),
		strings.Replace(minimal, "booking-api", "", 1),
		minimal[:len(minimal)-1] + `,"token":"SECRET"}`,
		minimal[:len(minimal)-1] + `,"relatedProjects":["booking"]}`,
		minimal[:len(minimal)-1] + `,"relatedProjects":["a","a"]}`,
		minimal[:len(minimal)-1] + `,"documentation":{"updateMode":"yes"}}`,
		minimal[:len(minimal)-1] + `,"sync":{"directory":"../outside","branch":"main"}}`,
		minimal[:len(minimal)-1] + `,"sync":{"directory":"/docs","branch":"main"}}`,
		minimal[:len(minimal)-1] + `,"sync":{"directory":"docs","branch":"-bad"}}`,
	} {
		write(t, root, data)
		if c, err := Load(root); err == nil || c != nil || strings.Contains(err.Error(), "SECRET") {
			t.Fatalf("accepted invalid config or leaked value: %.120s", data)
		}
	}
}

func TestRejectLinkedConfig(t *testing.T) {
	other := t.TempDir()
	write(t, other, minimal)
	for _, path := range []string{".docenv", Path} {
		root := t.TempDir()
		link := filepath.Join(root, path)
		if err := os.MkdirAll(filepath.Dir(link), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(filepath.Join(other, path), link); err != nil {
			t.Skip(err)
		}
		if _, err := Load(root); err == nil {
			t.Fatal("followed", path)
		}
	}
}
