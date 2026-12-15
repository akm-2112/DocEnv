// Package config reads shared project settings. Credentials belong outside Git.
package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"unicode"
)

const Path = ".docenv/config.json"

type Config struct {
	Version         int            `json:"version"`
	Server          string         `json:"server"`
	ProjectID       string         `json:"projectId"`
	RepositoryID    string         `json:"repositoryId"`
	RelatedProjects []string       `json:"relatedProjects,omitempty"`
	Sync            *Sync          `json:"sync,omitempty"`
	Documentation   *Documentation `json:"documentation,omitempty"`
}

type Sync struct {
	Directory     string `json:"directory"`
	Branch        string `json:"branch"`
	IncludeReadme bool   `json:"includeReadme"`
}

type Documentation struct {
	UpdateMode string `json:"updateMode"`
}

// Load returns (nil, nil) for a worktree that hasn't been configured yet.
func Load(root string) (*Config, error) {
	dir := filepath.Join(root, ".docenv")
	file := filepath.Join(root, Path)
	for _, path := range []string{dir, file} {
		info, err := os.Lstat(path)
		if errors.Is(err, fs.ErrNotExist) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		if path == dir && !info.IsDir() || path == file && !info.Mode().IsRegular() {
			return nil, fmt.Errorf("%s must be a regular file inside a local .docenv directory", Path)
		}
	}
	f, err := os.Open(file)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	const maxSize = 1 << 20
	data, err := io.ReadAll(io.LimitReader(f, maxSize+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxSize {
		return nil, fmt.Errorf("%s exceeds 1 MiB", Path)
	}
	var c Config
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	// Avoid printing values from an untrusted file, including misplaced secrets.
	if !json.Valid(data) {
		return nil, fmt.Errorf("%s contains invalid JSON", Path)
	}
	if err := dec.Decode(&c); err != nil {
		return nil, fmt.Errorf("%s contains an unknown field or incorrect value type", Path)
	}
	if err := c.validate(); err != nil {
		return nil, fmt.Errorf("%s: %w", Path, err)
	}
	return &c, nil
}

func clean(s string) bool {
	return s != "" && strings.TrimSpace(s) == s && strings.IndexFunc(s, unicode.IsControl) < 0
}

func (c Config) validate() error {
	if c.Version != 1 {
		return errors.New("expected version 1")
	}
	u, err := url.Parse(c.Server)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Hostname() == "" || u.User != nil ||
		strings.ContainsAny(c.Server, "?#\\ ") || strings.HasSuffix(u.Host, ":") {
		return errors.New("server must be an HTTP(S) URL without credentials, query or fragment")
	}
	if port := u.Port(); port != "" {
		n, err := strconv.ParseUint(port, 10, 16)
		if err != nil || n == 0 {
			return errors.New("invalid server port")
		}
	}
	if !clean(c.ProjectID) || !clean(c.RepositoryID) {
		return errors.New("projectId and repositoryId are required")
	}
	seen := map[string]bool{c.ProjectID: true}
	for _, id := range c.RelatedProjects {
		if !clean(id) || seen[id] {
			return errors.New("relatedProjects must contain distinct IDs other than projectId")
		}
		seen[id] = true
	}
	if s := c.Sync; s != nil {
		if !clean(s.Directory) || !fs.ValidPath(s.Directory) || s.Directory == "." || strings.ContainsAny(s.Directory, "\\:") {
			return errors.New("sync.directory must be a repository-relative folder using forward slashes")
		}
		if !clean(s.Branch) || strings.ContainsAny(s.Branch, " ~^:?*[\\") || strings.HasPrefix(s.Branch, "-") || !fs.ValidPath(s.Branch) || strings.Contains(s.Branch, "..") {
			return errors.New("sync.branch must be a branch name")
		}
	}
	if d := c.Documentation; d != nil {
		switch d.UpdateMode {
		case "manual", "suggest", "automatic":
		default:
			return errors.New("documentation.updateMode must be manual, suggest or automatic")
		}
	}
	return nil
}
