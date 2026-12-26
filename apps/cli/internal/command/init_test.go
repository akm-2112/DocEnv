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
	invoke(true, "1\nskip\n5\n\n", "--server", api.URL)
	if out := invoke(true, "1\n\n\n\n5\n", "--server", api.URL, "--dry-run"); !strings.Contains(out, `"directory": "docs"`) || !strings.Contains(out, `"branch": "main"`) {
		t.Fatal("Enter did not select the docs folder")
	}
	invoke(false, "2\n../outside\nmain\nn\n5\ny\n", "--server", api.URL)
	if _, err := os.Stat(filepath.Join(root, ".docenv")); !os.IsNotExist(err) {
		t.Fatal("created files without confirmation")
	}
	output := invoke(true, api.URL+"\n0\nx\n2\ndocs/\nrelease\ny\n5\ny\n")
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
	if !strings.Contains(output, "docenv agents install") {
		t.Fatal("skipping did not explain how to add the skill later")
	}
	skill := map[string]string{"claude": ".claude/skills/docenv/SKILL.md", "codex": ".agents/skills/docenv/SKILL.md", "standard": ".docenv/standard.md"}
	for _, c := range []struct{ existing, answer, want string }{
		{"", "", "claude codex standard"},
		{"CLAUDE.md", "", "claude standard"},
		{"AGENTS.md", "", "codex standard"},
		{"CLAUDE.md AGENTS.md", "", "claude codex standard"},
		{"AGENTS.md", "x\n9\n2", "claude standard"},
		{"", "3", "codex standard"},
		{"", "4", "standard"},
		{"", "5", ""},
	} {
		repo := t.TempDir()
		if err := exec.Command("git", "init", "-q", repo).Run(); err != nil {
			t.Fatal(err)
		}
		if err := os.Chdir(repo); err != nil {
			t.Fatal(err)
		}
		for _, name := range strings.Fields(c.existing) {
			if err := os.WriteFile(name, []byte("Team rules"), 0644); err != nil {
				t.Fatal(err)
			}
		}
		// Enter at the last question must leave the repository as it was.
		invoke(true, "1\n\n"+c.answer+"\n\n", "--server", api.URL)
		if _, err := os.Stat(".docenv"); !os.IsNotExist(err) {
			t.Fatal("added files without confirmation")
		}
		invoke(true, "1\n\n"+c.answer+"\ny\n", "--server", api.URL)
		for name, file := range skill {
			_, err := os.Stat(file)
			if (err == nil) != strings.Contains(c.want, name) {
				t.Fatalf("existing %q, answer %q: unexpected result for %s", c.existing, c.answer, name)
			}
		}
		for _, name := range strings.Fields(c.existing) {
			if data, err := os.ReadFile(name); err != nil || !bytes.HasPrefix(data, []byte("Team rules")) {
				t.Fatal("lost team rules")
			}
		}
	}
	// A script that pipes answers written before the question existed still works.
	repo := t.TempDir()
	if err := exec.Command("git", "init", "-q", repo).Run(); err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(repo); err != nil {
		t.Fatal(err)
	}
	reader, writer, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Close()
	fmt.Fprint(writer, "1\n\ny\n")
	writer.Close()
	cmd := command.NewRoot("dev")
	cmd.SetArgs([]string{"init", "--server", api.URL})
	cmd.SetIn(reader)
	cmd.SetOut(new(bytes.Buffer))
	if err := cmd.Execute(); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(".docenv/standard.md"); !os.IsNotExist(err) {
		t.Fatal("a piped script installed extra files")
	}
	// Setup without a sync folder can be finished by running it again.
	deferred, err := os.ReadFile(config.Path)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir("docs", 0755); err != nil {
		t.Fatal(err)
	}
	for _, input := range []string{"skip\n", "\n\n\nn\n"} {
		invoke(true, input)
	}
	invoke(true, "\n\n\n", "--dry-run")
	invoke(true, "", "--json")
	if now, err := os.ReadFile(config.Path); err != nil || !bytes.Equal(now, deferred) {
		t.Fatal("changed settings without confirmation")
	}
	before, err := config.Load(".")
	if err != nil {
		t.Fatal(err)
	}
	invoke(true, "\n\n\ny\n")
	finished, err := config.Load(".")
	if err != nil || finished.Sync == nil || finished.Sync.Directory != "docs" || finished.RepositoryID != before.RepositoryID {
		t.Fatal("did not add sync settings")
	}
	if err := finished.Replace(".", *before); err == nil {
		t.Fatal("replaced settings that changed during review")
	}
	if err := os.Chdir(nested); err != nil {
		t.Fatal(err)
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
