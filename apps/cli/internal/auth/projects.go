package auth

import (
	"context"
	"errors"
	"strings"
	"unicode"
)

type Project struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Access string `json:"aiAccess"`
}

// Projects returns only the projects the server allows for this token.
func (s Server) Projects(ctx context.Context, token string) ([]Project, error) {
	var result struct {
		Projects []Project `json:"projects"`
	}
	if err := s.get(ctx, token, "projects", 256<<10, &result); err != nil {
		return nil, err
	}
	if result.Projects == nil {
		return nil, errors.New("missing project list in DocEnv response")
	}
	seen := map[string]bool{}
	for _, p := range result.Projects {
		if strings.TrimSpace(p.Name) == "" || p.ID == "" || seen[p.ID] ||
			(p.Access != "read" && p.Access != "write" && p.Access != "disabled") ||
			strings.IndexFunc(p.Name+p.ID, unicode.IsControl) >= 0 ||
			strings.Contains(p.Name+p.ID, token) {
			return nil, errors.New("invalid project in DocEnv response")
		}
		seen[p.ID] = true
	}
	return result.Projects, nil
}
