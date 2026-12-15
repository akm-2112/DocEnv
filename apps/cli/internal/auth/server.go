// Package auth verifies personal tokens and keeps one login per DocEnv server.
package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
)

type Identity struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	ExpiresAt time.Time `json:"expiresAt"`
}

type Server struct{ base string }

func (s Server) String() string { return s.base }

// ParseServer accepts the web URL. Keep any deployment prefix in the key so
// two installations under the same host cannot share a credential by mistake.
func ParseServer(raw string) (Server, error) {
	bad := errors.New("use a DocEnv web URL without credentials, query or fragment")
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" || u.User != nil || strings.ContainsAny(raw, "?#\\ %") || strings.HasSuffix(u.Host, ":") {
		return Server{}, bad
	}
	host := strings.ToLower(u.Hostname())
	if u.Scheme != "https" && !(u.Scheme == "http" && (host == "localhost" || net.ParseIP(host).IsLoopback())) {
		return Server{}, errors.New("use HTTPS for DocEnv, except on localhost or a loopback address")
	}
	if port := u.Port(); port != "" {
		n, err := strconv.ParseUint(port, 10, 16)
		if err != nil || n == 0 {
			return Server{}, bad
		}
		if (u.Scheme == "https" && n == 443) || (u.Scheme == "http" && n == 80) {
			u.Host = strings.TrimSuffix(u.Host, ":"+port)
		}
	}
	u.Host = strings.ToLower(u.Host)
	u.Path = strings.TrimRight(u.Path, "/")
	for _, part := range strings.Split(u.Path, "/") {
		if part == "." || part == ".." {
			return Server{}, bad
		}
	}
	return Server{base: u.String()}, nil
}

var tokenFormat = regexp.MustCompile(`^docenv_pat_[A-Za-z0-9_-]{43}$`)

func (s Server) Verify(ctx context.Context, token string) (Identity, error) {
	if !tokenFormat.MatchString(token) {
		return Identity{}, errors.New("invalid personal token format")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.base+"/api/whoami", nil)
	if err != nil {
		return Identity{}, errors.New("invalid DocEnv server address")
	}
	req.Header.Set("Authorization", "Bearer "+token)
	client := http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return Identity{}, errors.New("cannot reach DocEnv, check the server address, connection and TLS certificate")
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case http.StatusUnauthorized:
		return Identity{}, errors.New("invalid, expired or revoked token. Run docenv login with a valid token")
	case http.StatusOK:
	default:
		return Identity{}, fmt.Errorf("DocEnv identity check returned HTTP %d. Check the web URL", res.StatusCode)
	}
	var id Identity
	data, err := io.ReadAll(io.LimitReader(res.Body, 16385))
	if err != nil || len(data) > 16384 || json.Unmarshal(data, &id) != nil || id.ID == "" || id.Name == "" || id.ExpiresAt.IsZero() ||
		strings.IndexFunc(id.Name, unicode.IsControl) >= 0 || strings.Contains(id.Name, token) || strings.Contains(id.ID, token) {
		return Identity{}, errors.New("invalid DocEnv identity response")
	}
	return id, nil
}
