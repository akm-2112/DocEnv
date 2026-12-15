package auth

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestServerIdentity(t *testing.T) {
	for raw, want := range map[string]string{
		"https://EXAMPLE.com:443/":       "https://example.com",
		"http://localhost:5173/":         "http://localhost:5173",
		"http://[::1]:80":                "http://[::1]",
		"https://docs.example.org/team/": "https://docs.example.org/team",
	} {
		got, err := ParseServer(raw)
		if err != nil || got.String() != want {
			t.Errorf("%s: %v, %v", raw, got, err)
		}
	}
	for _, raw := range []string{"", "http://company.example", "https://user:SECRET@docs.example", "https://example.com?key=SECRET", "https://example.com/#SECRET", "https://docs.example:0", "ftp://localhost", "https://example.com/../test", "https://example.com/%2e%2e", "http://localhost.example.com"} {
		if _, err := ParseServer(raw); err == nil || strings.Contains(err.Error(), "SECRET") {
			t.Errorf("unsafe server accepted or leaked: %s", raw)
		}
	}
}

func TestVerifyRejectsRedirectsAndMalformedResponses(t *testing.T) {
	token := "docenv_pat_" + strings.Repeat("x", 43)
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Error("followed a redirect")
	}))
	defer target.Close()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/redirect/api/whoami":
			http.Redirect(w, r, target.URL, http.StatusTemporaryRedirect)
		case "/echo/api/whoami":
			http.Error(w, token, 500)
		case "/missing/api/whoami":
			w.Write([]byte(`{"id":"id","name":"User"}`))
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
		}
	}))
	defer server.Close()
	for _, prefix := range []string{"/redirect", "/echo", "/missing"} {
		s, err := ParseServer(server.URL + prefix)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := s.Verify(context.Background(), token); err == nil || strings.Contains(err.Error(), token) {
			t.Errorf("unsafe response handling for %s", prefix)
		}
	}
}
