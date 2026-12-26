package command_test

import (
	"bytes"
	"fmt"
	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
	"github.com/akm-2112/DocEnv/apps/cli/internal/command"
	"github.com/zalando/go-keyring"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"testing"
)

func TestPreviewWithoutPublication(t *testing.T) {
	keyring.MockInit()
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.URL.Path != "/api/projects/p/repositories/repo/sources" {
			t.Errorf("unexpected upload or endpoint: %s %s", r.Method, r.URL.Path)
			http.Error(w, "denied", 403)
			return
		}
		fmt.Fprint(w, `{"sources":[],"canPublish":false}`)
	}))
	defer api.Close()
	server, err := auth.ParseServer(api.URL)
	if err != nil {
		t.Fatal(err)
	}
	if err := server.Save("docenv_pat_" + strings.Repeat("x", 43)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(t.TempDir())
	if err := exec.Command("git", "init", "-q").Run(); err != nil {
		t.Fatal(err)
	}
	for _, dir := range []string{"docs", ".docenv"} {
		if err := os.Mkdir(dir, 0700); err != nil {
			t.Fatal(err)
		}
	}
	cfg := fmt.Sprintf(`{"version":1,"server":%q,"projectId":"p","repositoryId":"repo","sync":{"directory":"docs","branch":"main"}}`, api.URL)
	if err := os.WriteFile(".docenv/config.json", []byte(cfg), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile("docs/test.md", []byte("# Private"), 0600); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		flags, want string
		denied      bool
	}{
		{"--dry-run", "Preview only", false}, {"--dry-run --json", `"canPublish":false`, false}, {"", "sync:publish", true},
	} {
		cmd := command.NewRoot("test")
		var out bytes.Buffer
		cmd.SetArgs(strings.Fields("sync --working-tree " + tc.flags))
		cmd.SetOut(&out)
		cmd.SetErr(&out)
		err := cmd.Execute()
		if err != nil {
			out.WriteString(err.Error())
		}
		if (err != nil) != tc.denied || !strings.Contains(out.String(), tc.want) {
			t.Errorf("%s: %s", tc.flags, out.String())
		}
	}
}
