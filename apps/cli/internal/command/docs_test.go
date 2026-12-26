package command_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"testing"

	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
	"github.com/akm-2112/DocEnv/apps/cli/internal/command"
	"github.com/zalando/go-keyring"
)

func TestDocuments(t *testing.T) {
	keyring.MockInit()
	token := "docenv_pat_" + strings.Repeat("x", 43)
	base := "/api/projects/p"
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+token {
			t.Error("missing login")
		}
		switch r.Method + " " + r.URL.Path {
		case "GET " + base:
			fmt.Fprint(w, `{"documents":[{"id":"d","title":"Guide","aiAccess":"read"}]}`)
		case "POST " + base + "/search":
			var body struct{ Query string }
			if json.NewDecoder(r.Body).Decode(&body) != nil {
				t.Error("missing query")
			}
			if body.Query == "expired" {
				http.Error(w, token, 401)
				return
			}
			if body.Query != "checkout API" {
				t.Error("wrong query")
			}
			fmt.Fprint(w, `{"results":[{"id":"d","title":"Guide","snippet":"checkout API"}],"hasMore":true}`)
		case "GET " + base + "/documents/d/outline":
			fmt.Fprint(w, `{"documentId":"d","liveVersion":"7","outline":[{"id":"h","level":1,"title":"One","children":[{"id":"s","level":3,"title":"Two","children":[]}]}]}`)
		case "PUT " + base + "/documents/d/sections/s":
			var payload struct {
				ExpectedLiveVersion string
				Body                []json.RawMessage
			}
			if r.Header.Get("Content-Type") != "application/json" || json.NewDecoder(r.Body).Decode(&payload) != nil || payload.Body == nil {
				t.Error("invalid section request")
			}
			switch payload.ExpectedLiveVersion {
			case "7":
				if len(payload.Body) != 1 || string(payload.Body[0]) != `{"type":"paragraph"}` {
					t.Error("unexpected body")
				}
				fmt.Fprint(w, `{"changed":true,"liveVersion":"8","revisionId":"rev"}`)
			case "8":
				if len(payload.Body) != 0 {
					t.Error("clear requires empty array")
				}
				fmt.Fprint(w, `{"changed":false,"liveVersion":"8"}`)
			case "6":
				http.Error(w, token, 409)
			case "5":
				http.Error(w, token, 403)
			case "4":
				http.Error(w, token, 422)
			default:
				t.Error("unexpected version")
			}
		case "GET " + base + "/documents/d/sections/s":
			fmt.Fprint(w, `{"documentId":"d","liveVersion":"7","section":{"id":"s","title":"Two","parentId":"h","level":3},"body":[{"type":"paragraph","content":[{"type":"text","text":"Only this"}]}],"openStart":0,"openEnd":0}`)
		case "GET " + base + "/documents/d/content":
			fmt.Fprintf(w, `{"version":3,"content":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"\u001bHello %s","marks":[{"type":"bold"}]}]}]}}`, token)
		case "GET " + base + "/documents/disabled/content":
			http.Error(w, token, 403)
		case "GET " + base + "/documents/missing/content":
			http.Error(w, token, 404)
		default:
			t.Error("unexpected route")
		}
	}))
	defer api.Close()
	s, err := auth.ParseServer(api.URL)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Save(token); err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err = exec.Command("git", "init", "-q", dir).Run(); err != nil {
		t.Fatal(err)
	}
	old, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Chdir(dir); err != nil {
		t.Fatal(err)
	}
	defer os.Chdir(old)
	if err = os.Mkdir(".docenv", 0700); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(".docenv/config.json", []byte(fmt.Sprintf(`{"version":1,"server":%q,"projectId":"p","repositoryId":"repo"}`, api.URL)), 0600); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile("body.json", []byte(`[{"type":"paragraph"}]`), 0600); err != nil {
		t.Fatal(err)
	}
	const update = "update d --section s --expected-live-version "
	for _, tc := range []struct {
		args, want string
		fail       bool
	}{
		{update + "7 --file body.json --json", `"revisionId":"rev"`, false},
		{update + "7 --file -", "revision rev", false},
		{update + "8 --clear", "Unchanged", false},
		{update + "6 --file -", "reconcile", true},
		{update + "5 --file -", "write denied", true},
		{update + "4 --file -", "unsafe", true},
		{update + "bad --file -", "decimal", true},
		{update + "7 --clear --file -", "file clear", true},
		{"update d --section s --file -", "required", true},
		{"list --json --fields id,title", `[{"id":"d","title":"Guide"}]`, false},
		{"list --quiet", "", false},
		{"list --fields id", "requires", true},
		{"search checkout API", "More matches", false},
		{"search expired", "expired", true},
		{"read d", "Hello [REDACTED DOCENV TOKEN]", false},
		{"read d --json", "bold", false},
		{"outline d", "  s  Two", false},
		{"read d --outline --json", `"liveVersion":"7"`, false},
		{"read d --section s", "Only this", false},
		{"read d --section s --json", `"parentId":"h"`, false},
		{"read disabled", "AI access is off", true},
		{"read missing", "outside your access", true},
		{"read ../d", "invalid document", true},
		{"read d --section ../s", "invalid section", true},
	} {
		t.Run(tc.args, func(t *testing.T) {
			cmd := command.NewRoot("dev")
			var out bytes.Buffer
			cmd.SetArgs(append([]string{"docs"}, strings.Fields(tc.args)...))
			cmd.SetIn(strings.NewReader(`[{"type":"paragraph"}]`))
			cmd.SetOut(&out)
			cmd.SetErr(&out)
			err := cmd.Execute()
			if tc.want == "reconcile" && (!errors.Is(err, auth.ErrConflict) || out.Len() != 0) {
				t.Fatal("expected typed conflict without success output")
			}
			got := out.String()
			if err != nil {
				got += err.Error()
			}
			if strings.Contains(got, token) || strings.Contains(got, "\x1b") {
				t.Fatal("unsafe output")
			}
			if (err != nil) != tc.fail || !strings.Contains(got, tc.want) || (tc.want == "" && got != "") {
				t.Errorf("unexpected result %q", got)
			}
		})
	}
}
