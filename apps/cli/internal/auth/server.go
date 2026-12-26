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

	"github.com/akm-2112/DocEnv/apps/cli/internal/docsync"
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

// get is shared by the read-only setup requests. Never forward a bearer
// token on redirects or include the server's response body in diagnostics.
func (s Server) get(ctx context.Context, token, path string, limit int64, result any) error {
	if !tokenFormat.MatchString(token) {
		return errors.New("invalid personal token format")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.base+"/api/"+path, nil)
	if err != nil {
		return errors.New("invalid DocEnv server address")
	}
	req.Header.Set("Authorization", "Bearer "+token)
	return request(req, limit, result)
}

// Documents may contain accidentally pasted credentials, including credentials
// belonging to someone other than the caller. Never print them in CLI results.
var embeddedToken = regexp.MustCompile(`docenv_pat_[A-Za-z0-9_-]{43}`)

func request(req *http.Request, limit int64, result any) error {
	client := http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return errors.New("cannot reach DocEnv, check the server address, connection and TLS certificate")
	}
	defer res.Body.Close()
	if req.Method == http.MethodPut && strings.HasSuffix(req.URL.Path, "/sources") {
		switch res.StatusCode {
		case 409:
			return docsync.FileError("this document changed or is protected. Preview again")
		case 403:
			return docsync.FileError("sync denied. Check project Edit access and sync:publish")
		case 422:
			return docsync.RejectedMarkdown
		case 400:
			return errors.New("invalid repository publication")
		case 413:
			return docsync.FileError("the file is larger than the server allows")
		}
	} else if req.Method == http.MethodPut {
		switch res.StatusCode {
		case http.StatusConflict:
			return ErrConflict
		case http.StatusForbidden:
			return errors.New("write denied. Check Edit access, credential scope, AI policy and repository ownership")
		case http.StatusUnprocessableEntity:
			return errors.New("unsafe or invalid section edit. Check block structure, headings, images and linked diagrams")
		case http.StatusBadRequest:
			return errors.New("invalid section body or expected live version")
		case http.StatusRequestEntityTooLarge:
			return errors.New("section update exceeds the server request limit")
		}
	}
	switch res.StatusCode {
	case http.StatusForbidden:
		if strings.Contains(req.URL.Path, "/api/projects/") && !strings.Contains(req.URL.Path, "/repositories/") {
			return errors.New("AI access is off for this project or credential. Ask a workspace admin to check AI permissions, and check your token’s AI access")
		}
		return errors.New("DocEnv refused this request. Check your access and the web URL")
	case http.StatusConflict:
		return errors.New("document changed. Stop and ask for a fresh passage handoff")
	case http.StatusUnauthorized:
		if req.Header.Get("Authorization") == "" {
			return errors.New("SSH login failed. Check your registered key and server URL, then retry")
		}
		return errors.New("invalid, expired or revoked token. Run docenv login with a valid token")
	case http.StatusNotFound:
		return errors.New("DocEnv resource not found or outside your access. Check the server, project and IDs")
	case http.StatusOK:
	default:
		return fmt.Errorf("DocEnv request returned HTTP %d. Check the web URL", res.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if strings.Contains(req.URL.Path, "/api/projects/") && embeddedToken.Match(data) {
		data = embeddedToken.ReplaceAllLiteral(data, []byte("[REDACTED DOCENV TOKEN]"))
	}
	if err != nil || int64(len(data)) > limit || json.Unmarshal(data, result) != nil {
		return errors.New("invalid DocEnv API response")
	}
	return nil
}

func (s Server) Verify(ctx context.Context, token string) (Identity, error) {
	var id Identity
	if err := s.get(ctx, token, "whoami", 16384, &id); err != nil {
		return Identity{}, err
	}
	if id.ID == "" || id.Name == "" || id.ExpiresAt.IsZero() ||
		strings.IndexFunc(id.Name, unicode.IsControl) >= 0 || strings.Contains(id.Name, token) || strings.Contains(id.ID, token) {
		return Identity{}, errors.New("invalid DocEnv identity response")
	}
	return id, nil
}
