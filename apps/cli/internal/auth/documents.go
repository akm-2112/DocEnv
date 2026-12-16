package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf16"
)

var identifier = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,128}$`)
var invalidDocument = errors.New("invalid DocEnv document response")

// Documents scopes all reads to one project. Config and CLI IDs are untrusted URL segments.
type Documents struct {
	server      Server
	token, path string
}

func (s Server) Documents(project string) (Documents, error) {
	if !identifier.MatchString(project) {
		return Documents{}, errors.New("invalid project ID")
	}
	token, err := s.Token()
	if err != nil {
		return Documents{}, err
	}
	if !tokenFormat.MatchString(token) {
		return Documents{}, errors.New("invalid saved credential. Run docenv login")
	}
	return Documents{s, token, "projects/" + project}, nil
}

type Document struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Access string `json:"aiAccess"`
}

func (d Documents) List(ctx context.Context) ([]Document, error) {
	var result struct{ Documents []Document }
	if err := d.server.get(ctx, d.token, d.path, 4<<20, &result); err != nil {
		return nil, err
	}
	if result.Documents == nil {
		return nil, invalidDocument
	}
	for _, doc := range result.Documents {
		if !identifier.MatchString(doc.ID) || doc.Title == "" || (doc.Access != "read" && doc.Access != "write") {
			return nil, invalidDocument
		}
	}
	return result.Documents, nil
}

type SearchResults struct {
	Results []struct {
		ID      string  `json:"id"`
		Title   string  `json:"title"`
		Snippet *string `json:"snippet"`
	} `json:"results"`
	HasMore bool `json:"hasMore"`
}

func (d Documents) Search(ctx context.Context, query string) (SearchResults, error) {
	var result SearchResults
	query = strings.TrimSpace(query)
	if query == "" || len(utf16.Encode([]rune(query))) > 120 || strings.ContainsRune(query, 0) {
		return result, errors.New("enter a search query of 1–120 characters")
	}
	body, err := json.Marshal(map[string]string{"query": query})
	if err != nil {
		return result, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.server.base+"/api/"+d.path+"/search", bytes.NewReader(body))
	if err != nil {
		return result, errors.New("invalid DocEnv server address")
	}
	req.Header.Set("Authorization", "Bearer "+d.token)
	req.Header.Set("Content-Type", "application/json")
	if err := request(req, 256<<10, &result); err != nil {
		return result, err
	}
	if result.Results == nil {
		return result, invalidDocument
	}
	for _, hit := range result.Results {
		if !identifier.MatchString(hit.ID) || hit.Title == "" {
			return result, invalidDocument
		}
	}
	return result, nil
}
