package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
)

type Heading struct {
	ID       string    `json:"id"`
	Title    string    `json:"title"`
	Level    int       `json:"level"`
	Children []Heading `json:"children"`
}

type Outline struct {
	DocumentID  string    `json:"documentId"`
	LiveVersion string    `json:"liveVersion"`
	Outline     []Heading `json:"outline"`
}

// Preserve editor nodes, including marks and attributes, for JSON consumers.
type Content struct {
	Content json.RawMessage `json:"content"`
	Version *int            `json:"version"`
}

type Section struct {
	DocumentID  string `json:"documentId"`
	LiveVersion string `json:"liveVersion"`
	Section     struct {
		ID       string  `json:"id"`
		Title    string  `json:"title"`
		Level    int     `json:"level"`
		ParentID *string `json:"parentId"`
	} `json:"section"`
	Body      []json.RawMessage `json:"body"`
	OpenStart int               `json:"openStart"`
	OpenEnd   int               `json:"openEnd"`
}

func (d Documents) fetch(ctx context.Context, id, route string, result any) error {
	if !identifier.MatchString(id) {
		return errors.New("invalid document ID")
	}
	return d.server.get(ctx, d.token, d.path+"/documents/"+id+"/"+route, 16<<20, result)
}

func (d Documents) Outline(ctx context.Context, id string) (Outline, error) {
	var result Outline
	if err := d.fetch(ctx, id, "outline", &result); err != nil {
		return result, err
	}
	if result.DocumentID != id || result.LiveVersion == "" || result.Outline == nil {
		return result, invalidDocument
	}
	return result, nil
}

func (d Documents) Read(ctx context.Context, id string) (Content, error) {
	var result Content
	if err := d.fetch(ctx, id, "content", &result); err != nil {
		return result, err
	}
	var node struct{ Type string }
	if result.Version == nil || json.Unmarshal(result.Content, &node) != nil || node.Type != "doc" {
		return result, invalidDocument
	}
	return result, nil
}

func (d Documents) Section(ctx context.Context, id, section string) (Section, error) {
	var result Section
	if !identifier.MatchString(section) {
		return result, errors.New("invalid section ID")
	}
	if err := d.fetch(ctx, id, "sections/"+section, &result); err != nil {
		return result, err
	}
	if result.DocumentID != id || result.Section.ID != section || result.LiveVersion == "" || result.Body == nil {
		return result, invalidDocument
	}
	return result, nil
}

type Related struct {
	Documents []struct {
		ID    string  `json:"id"`
		Title string  `json:"title"`
		Label *string `json:"label"`
	} `json:"documents"`
}

func (d Documents) Related(ctx context.Context, id string) (Related, error) {
	var result Related
	if err := d.fetch(ctx, id, "related", &result); err != nil {
		return result, err
	}
	if result.Documents == nil {
		return result, invalidDocument
	}
	for _, doc := range result.Documents {
		if !identifier.MatchString(doc.ID) || doc.Title == "" {
			return result, invalidDocument
		}
	}
	return result, nil
}

type Passage struct {
	ProjectID   string  `json:"projectId"`
	DocumentID  string  `json:"documentId"`
	SectionID   *string `json:"sectionId"`
	LiveVersion string  `json:"liveVersion"`
	From        int     `json:"from"`
	To          int     `json:"to"`
	Text        string  `json:"text"`
}

func (d Documents) Passage(ctx context.Context, id, version string, from, to int) (Passage, error) {
	var result Passage
	if !liveVersion.MatchString(version) || from < 1 || to <= from || to-from > 16000 {
		return result, errors.New("invalid passage reference")
	}
	path := fmt.Sprintf("passage?from=%d&to=%d&liveVersion=%s", from, to, version)
	if err := d.fetch(ctx, id, path, &result); err != nil {
		return result, err
	}
	if result.DocumentID != id || d.path != "projects/"+result.ProjectID || result.From != from || result.To != to || result.LiveVersion != version || result.Text == "" {
		return result, invalidDocument
	}
	return result, nil
}
