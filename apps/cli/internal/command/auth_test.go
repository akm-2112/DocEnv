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

	"github.com/akm-2112/DocEnv/apps/cli/internal/command"
	"github.com/zalando/go-keyring"
)

func TestLoginLifecycle(t *testing.T) {
	keyring.MockInit()
	token := "docenv_pat_" + strings.Repeat("x", 43)
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/whoami" || r.Method != "GET" {
			t.Error("unexpected request")
		}
		if r.Header.Get("Authorization") != "Bearer "+token {
			http.Error(w, "invalid", 401)
			return
		}
		fmt.Fprint(w, `{"id":"1","name":"Test User","expiresAt":"2099-01-01T00:00:00Z"}`)
	}))
	defer api.Close()
	invoke := func(success bool, input string, args ...string) string {
		t.Helper()
		root := command.NewRoot("dev")
		var stdout, stderr bytes.Buffer
		root.SetArgs(args)
		root.SetOut(&stdout)
		root.SetErr(&stderr)
		root.SetIn(strings.NewReader(input))
		err := root.Execute()
		if strings.Contains(stdout.String()+stderr.String()+fmt.Sprint(err), "docenv_pat_") {
			t.Fatal("exposed token")
		}
		if (err == nil) != success || (!success && stdout.Len() != 0) || stderr.Len() != 0 {
			t.Fatalf("%v: unexpected result %v", args, err)
		}
		return stdout.String()
	}
	invoke(false, "", "whoami", "--server", api.URL)
	invoke(false, "", "login", token)
	invoke(false, token, "login", "--token-stdin")
	invoke(false, token, "login", "--server", api.URL, "--json")
	got := invoke(true, token+"\n", "login", "--server", api.URL+"/", "--token-stdin", "--json")
	if !json.Valid([]byte(got)) || !strings.Contains(got, "Test User") {
		t.Fatal("expected identity JSON")
	}
	invoke(false, "docenv_pat_"+strings.Repeat("a", 43), "login", "--server", api.URL, "--token-stdin")
	invoke(false, "", "whoami", "--server", api.URL+"/other")
	for range 2 {
		repo := t.TempDir()
		if err := exec.Command("git", "init", "-q", repo).Run(); err != nil {
			t.Fatal(err)
		}
		dir := filepath.Join(repo, ".docenv")
		if err := os.Mkdir(dir, 0755); err != nil {
			t.Fatal(err)
		}
		data := fmt.Sprintf(`{"version":1,"server":%q,"projectId":"booking","repositoryId":"api"}`, api.URL)
		if err := os.WriteFile(filepath.Join(dir, "config.json"), []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
		old, err := os.Getwd()
		if err != nil {
			t.Fatal(err)
		}
		if err := os.Chdir(repo); err != nil {
			t.Fatal(err)
		}
		func() {
			defer os.Chdir(old)
			if !strings.Contains(invoke(true, "", "whoami"), "Test User") {
				t.Fatal("missing identity")
			}
		}()
	}
	api.Close()
	invoke(false, "", "whoami", "--server", api.URL)
	invoke(false, "", "login", token)
	if !strings.Contains(invoke(true, "", "logout", "--server", api.URL, "--json"), `"signedIn":false`) {
		t.Fatal("expected offline logout")
	}
	invoke(true, "", "logout", "--server", api.URL)
}
