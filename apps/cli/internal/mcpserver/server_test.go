package mcpserver

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/zalando/go-keyring"
)

func connect(t *testing.T, c config.Config, writes bool) *mcp.ClientSession {
	t.Helper()
	ctx := t.Context()
	server, err := New(c, "test", writes)
	if err != nil {
		t.Fatal(err)
	}
	a, b := mcp.NewInMemoryTransports()
	ss, err := server.Connect(ctx, a, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ss.Close() })
	client := mcp.NewClient(&mcp.Implementation{Name: "trial", Version: "1"}, nil)
	cs, err := client.Connect(ctx, b, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { cs.Close() })
	return cs
}

func TestMappingAndWrites(t *testing.T) {
	keyring.MockInit()
	ctx := t.Context()
	token := "docenv_pat_" + strings.Repeat("a", 43)
	var attempts atomic.Int32
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+token {
			t.Error("wrong credential")
		}
		switch r.Method + " " + r.URL.Path {
		case "GET /api/projects":
			fmt.Fprint(w, `{"projects":[{"id":"primary","name":"API","aiAccess":"write"},{"id":"shared","name":"Shared","aiAccess":"write"},{"id":"other","name":"Private","aiAccess":"read"}]}`)
		case "GET /api/projects/shared":
			fmt.Fprint(w, `{"documents":[{"id":"d","title":"Guide","aiAccess":"write"}]}`)
		case "GET /api/projects/primary/documents/d/passage":
			if r.URL.Query().Get("liveVersion") != "3" {
				http.Error(w, "stale", 409)
				return
			}
			fmt.Fprint(w, `{"projectId":"primary","documentId":"d","from":1,"to":5,"text":"Test","liveVersion":"3"}`)
		case "GET /api/projects/primary/documents/d/related":
			fmt.Fprint(w, `{"documents":[{"id":"n","title":"Example","label":"Details"}]}`)
		case "PUT /api/projects/primary/documents/d/sections/s":
			attempts.Add(1)
			var payload struct {
				ExpectedLiveVersion string
				Body                []json.RawMessage
			}
			if json.NewDecoder(r.Body).Decode(&payload) != nil || payload.ExpectedLiveVersion != "3" || len(payload.Body) != 1 {
				t.Error("bad replacement")
			}
			http.Error(w, token, 409)
		default:
			t.Error("unexpected request")
		}
	}))
	defer api.Close()
	server, err := auth.ParseServer(api.URL)
	if err != nil {
		t.Fatal(err)
	}
	if err = server.Save(token); err != nil {
		t.Fatal(err)
	}
	c := config.Config{Server: api.URL, ProjectID: "primary", RelatedProjects: []string{"shared"}}
	ro := connect(t, c, false)
	tools, err := ro.ListTools(ctx, nil)
	if err != nil || len(tools.Tools) != 8 {
		t.Fatal("expected eight reads", err)
	}
	for _, tool := range tools.Tools {
		if !tool.Annotations.ReadOnlyHint || tool.Name == "update_section" {
			t.Fatal("unexpected write tool")
		}
	}
	call := func(cs *mcp.ClientSession, name string, args map[string]any, fail bool) string {
		t.Helper()
		result, err := cs.CallTool(ctx, &mcp.CallToolParams{Name: name, Arguments: args})
		if err != nil {
			t.Fatal(err)
		}
		raw, err := json.Marshal(result)
		if err != nil || result.IsError != fail || strings.Contains(string(raw), token) {
			t.Fatalf("unexpected %s result", name)
		}
		return string(raw)
	}
	if data := call(ro, "list_projects", map[string]any{}, false); strings.Contains(data, "Private") || !strings.Contains(data, "Shared") {
		t.Fatal("project filter")
	}
	if data := call(ro, "list_documents", map[string]any{"projectId": "shared"}, false); strings.Contains(data, "write") {
		t.Fatal("related project advertised write access")
	}
	call(ro, "list_documents", map[string]any{"projectId": "other"}, true)
	call(ro, "related_documents", map[string]any{"documentId": "d"}, false)
	ref := map[string]any{"server": api.URL, "projectId": "primary", "documentId": "d", "from": 1, "to": 5, "liveVersion": "3"}
	call(ro, "read_passage", ref, false)
	ref["liveVersion"] = "2"
	if !strings.Contains(call(ro, "read_passage", ref, true), "fresh passage") {
		t.Fatal("missing stale warning")
	}
	ref["server"] = "https://other.example"
	call(ro, "read_passage", ref, true)
	rw := connect(t, c, true)
	args := map[string]any{"projectId": "shared", "documentId": "d", "sectionId": "s", "expectedLiveVersion": "3", "body": []any{map[string]any{"type": "paragraph"}}}
	call(rw, "update_section", args, true)
	delete(args, "projectId")
	if !strings.Contains(call(rw, "update_section", args, true), "reconcile") {
		t.Fatal("missing conflict guidance")
	}
	args["body"] = []any{}
	call(rw, "update_section", args, true)
	if attempts.Load() != 1 {
		t.Fatal("unexpected write or retry")
	}
	if err = server.Forget(); err != nil {
		t.Fatal(err)
	}
	call(ro, "list_projects", map[string]any{}, true)
}
