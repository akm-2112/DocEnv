package command_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
	"github.com/akm-2112/DocEnv/apps/cli/internal/command"
	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
	"github.com/zalando/go-keyring"
)

func TestInit(t *testing.T) {
	keyring.MockInit()
	token := "docenv_pat_" + strings.Repeat("z", 43)
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.Header.Get("Authorization") != "Bearer "+token {
			t.Error("unexpected write or credential")
		}
		switch r.URL.Path {
		case "/api/whoami":
			fmt.Fprint(w, `{"id":"1","name":"Test User","expiresAt":"2099-01-01T00:00:00Z"}`)
		case "/api/projects":
			fmt.Fprint(w, `{"projects":[{"id":"one","name":"Booking","aiAccess":"write"},{"id":"two","name":"Booking","aiAccess":"read"}]}`)
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
		}
	}))
	defer api.Close()
	server, err := auth.ParseServer(api.URL)
	if err != nil {
		t.Fatal(err)
	}
	if err := server.Save(token); err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	if err := exec.Command("git", "init", "-q", root).Run(); err != nil {
		t.Fatal(err)
	}
	nested := filepath.Join(root, "docs")
	if err := os.Mkdir(nested, 0755); err != nil {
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
	invoke := func(ok bool, input string, args ...string) string {
		t.Helper()
		cmd := command.NewRoot("dev")
		cmd.SetArgs(append([]string{"init"}, args...))
		cmd.SetIn(strings.NewReader(input))
		var stdout, stderr bytes.Buffer
		cmd.SetOut(&stdout)
		cmd.SetErr(&stderr)
		err := cmd.Execute()
		if (err == nil) != ok || strings.Contains(stdout.String()+stderr.String()+fmt.Sprint(err), token) {
			t.Fatalf("unexpected init result for %v", args)
		}
		return stdout.String()
	}
	invoke(false, "", "--json")
	invoke(false, "", "--server", api.URL, "--project", "forbidden", "--json")
	preview := invoke(true, "", "--server", api.URL, "--project", "two", "--json")
	if !json.Valid([]byte(preview)) || !strings.Contains(preview, `"projectId":"two"`) {
		t.Fatal("bad JSON preview")
	}
	invoke(false, "1\n\n", "--server", api.URL)
	invoke(true, "1\n\n\n", "--server", api.URL)
	invoke(true, "1\n\n", "--server", api.URL, "--dry-run")
	invoke(false, "2\n../outside\nmain\nn\ny\n", "--server", api.URL)
	if _, err := os.Stat(filepath.Join(root, ".docenv")); !os.IsNotExist(err) {
		t.Fatal("created files without confirmation")
	}
	output := invoke(true, api.URL+"\n0\nx\n2\ndocs/\nrelease\ny\ny\n")
	path := filepath.Join(root, config.Path)
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(output, string(data)) || bytes.Contains(data, []byte(token)) {
		t.Fatal("saved content did not match preview or leaked a credential")
	}
	c, err := config.Load(root)
	if err != nil || c.ProjectID != "two" || c.Sync == nil || c.Sync.Directory != "docs" || c.Sync.Branch != "release" || !c.Sync.IncludeReadme {
		t.Fatal("incorrect settings")
	}
	api.Close()
	invoke(true, "")
	instruction := filepath.Join(root, "AGENTS.md")
	if err := os.WriteFile(instruction, []byte("Local conventions"), 0644); err != nil {
		t.Fatal(err)
	}
	options := []string{"--agents", "codex,claude,generic"}
	preview = invoke(true, "", append(options, "--json")...)
	if !json.Valid([]byte(preview)) || strings.Contains(preview, "Local conventions") || !strings.Contains(preview, ".claude/skills/docenv/SKILL.md") {
		t.Fatal("invalid agent preview")
	}
	invoke(true, "n\n", options...)
	if _, err := os.Stat(filepath.Join(root, "CLAUDE.md")); !os.IsNotExist(err) {
		t.Fatal("installed without approval")
	}
	invoke(true, "y\n", options...)
	installed, err := os.ReadFile(instruction)
	if err != nil || !bytes.HasPrefix(installed, []byte("Local conventions")) || bytes.Count(installed, []byte("<!-- docenv:start -->")) != 1 {
		t.Fatal("incorrect instruction merge")
	}
	invoke(true, "", options...)
	changed := bytes.Replace(installed, []byte("## DocEnv"), []byte("## Team"), 1)
	if err = os.WriteFile(instruction, changed, 0644); err != nil {
		t.Fatal(err)
	}
	invoke(true, "n\n", options...)
	kept, err := os.ReadFile(instruction)
	if err != nil || !bytes.Equal(kept, changed) {
		t.Fatal("overwrote edited instructions")
	}
	invoke(false, "", "--project", "one")
	after, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(data, after) {
		t.Fatal("repeat setup changed config")
	}
}
