package docsync

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"unicode/utf8"

	"github.com/akm-2112/DocEnv/apps/cli/internal/repository"
)

type Publication struct {
	Path        string  `json:"path"`
	Expected    *Source `json:"expected"`
	WorkingTree bool    `json:"workingTree"`
	State       string  `json:"state"`
	Markdown    *string `json:"markdown,omitempty"`
}

type Receipt struct {
	DocumentID string `json:"documentId,omitempty"`
	RevisionID string `json:"revisionId,omitempty"`
}

type Publisher func(context.Context, Publication) (Receipt, error)

// Reread only changed files. Never send bytes that differ from the preview.
func (p Plan) markdown(ctx context.Context, root string, f Change) (string, error) {
	var data []byte
	var err error
	if p.WorkingTree {
		tree, e := os.OpenRoot(root)
		if e != nil {
			return "", e
		}
		defer tree.Close()
		ok, e := regular(tree, f.Path)
		if e != nil || !ok {
			return "", errors.New("file unavailable")
		}
		data, err = tree.ReadFile(f.Path)
	} else {
		data, err = repository.Git(ctx, root, "cat-file", "blob", p.Commit+":"+f.Path).Output()
	}
	if err != nil || fmt.Sprintf("%x", sha256.Sum256(data)) != f.SHA256 {
		return "", errors.New("file changed during sync. Run sync again")
	}
	if !utf8.Valid(data) || bytes.IndexByte(data, 0) >= 0 {
		return "", errors.New("expected UTF-8 Markdown")
	}
	return string(data), nil
}

func (p *Plan) Publish(ctx context.Context, root string, sources []Source, send Publisher) error {
	if p.InferredDirectory {
		return errors.New("configure sync.directory and sync.branch before publishing")
	}
	existing := map[string]*Source{}
	for _, s := range sources {
		s.Refresh = false // Server hint, not part of the optimistic lock.
		existing[s.Path] = &s
	}
	var failures []error
	for i, f := range p.Files {
		old := existing[f.Path]
		req := Publication{Path: f.Path, Expected: old, WorkingTree: p.WorkingTree, State: "synced"}
		switch f.Status {
		case "unchanged", "excluded", "protected":
			continue
		case "conflict":
			failures = append(failures, fmt.Errorf("%q: pending Git publication conflicts with HEAD", f.Path))
			continue
		case "pause", "missing":
			req.State = "missing"
			if f.Status == "pause" {
				req.State = "paused"
			}
			if old.State == req.State {
				continue
			}
		case "create", "update", "resume", "confirm":
			text, err := p.markdown(ctx, root, f)
			if err != nil {
				return fmt.Errorf("%q: %w", f.Path, err)
			}
			req.Markdown = &text
		default:
			return errors.New("unknown sync action")
		}
		receipt, err := send(ctx, req)
		if err != nil {
			return fmt.Errorf("%q: %w", f.Path, err)
		}
		p.Files[i].Receipt = receipt
	}
	return errors.Join(failures...)
}
