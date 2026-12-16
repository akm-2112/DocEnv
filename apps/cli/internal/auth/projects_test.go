package auth

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestProjects(t *testing.T) {
	token := "docenv_pat_" + strings.Repeat("a", 43)
	for _, tc := range []struct {
		response string
		valid    bool
	}{
		{`{"projects":[{"id":"a","name":"Booking","aiAccess":"read"},{"id":"b","name":"Booking","aiAccess":"write"}]}`, true},
		{`{"projects":[]}`, true},
		{`{}`, false},
		{`{"projects":[{"id":"a","name":"Bad\u001b","aiAccess":"read"}]}`, false},
		{`{"projects":[{"id":"a","name":"Test","aiAccess":"admin"}]}`, false},
	} {
		api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/team/api/projects" || r.Method != "GET" || r.Header.Get("Authorization") != "Bearer "+token {
				t.Error("wrong project request")
			}
			io.WriteString(w, tc.response)
		}))
		server, err := ParseServer(api.URL + "/team")
		if err != nil {
			t.Fatal(err)
		}
		_, err = server.Projects(context.Background(), token)
		api.Close()
		if (err == nil) != tc.valid {
			t.Errorf("response %s: %v", tc.response, err)
		}
	}
}
