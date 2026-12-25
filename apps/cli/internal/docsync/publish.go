package docsync

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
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
func (p Plan) read(ctx context.Context, root string, f Change) ([]byte, error) {
	var data []byte
	var err error
	if p.WorkingTree {
		tree, e := os.OpenRoot(root)
		if e != nil {
			return nil, e
		}
		defer tree.Close()
		ok, e := regular(tree, f.Path)
		if e != nil || !ok {
			return nil, errors.New("file unavailable")
		}
		data, err = tree.ReadFile(f.Path)
	} else {
		data, err = repository.Git(ctx, root, "cat-file", "blob", p.Commit+":"+f.Path).Output()
	}
	if err != nil || fmt.Sprintf("%x", sha256.Sum256(data)) != f.SHA256 {
		return nil, errors.New("file changed during sync. Run sync again")
	}
	return data, nil
}

// FileError refuses one file. The other files can still be published.
type FileError string

func (e FileError) Error() string { return string(e) }

const RejectedMarkdown = FileError("unsupported or invalid Markdown")

func (p *Plan) Publish(ctx context.Context, root string, sources []Source, send Publisher) error {
	if p.InferredDirectory {
		return errors.New("configure sync.directory and sync.branch before publishing")
	}
	existing := map[string]*Source{}
	for _, s := range sources {
		s.Refresh = false // Server hint, not part of the optimistic lock.
		existing[s.Path] = &s
	}
	var stopped error
	var failed []string
	for i, f := range p.Files {
		change := &p.Files[i]
		old := existing[f.Path]
		req := Publication{Path: f.Path, Expected: old, WorkingTree: p.WorkingTree, State: "synced"}
		switch f.Status {
		case "unchanged", "excluded", "protected":
			continue
		case "conflict":
			failed = append(failed, strconv.Quote(f.Path))
			change.Problem = "a pending publication conflicts with HEAD"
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
		default:
			return errors.New("unknown sync action")
		}
		if stopped != nil {
			p.mark(change, "not sent")
			continue
		}
		if err := p.publish(ctx, root, change, req, send); err != nil {
			failed = append(failed, strconv.Quote(f.Path))
			p.mark(change, "failed")
			var refused FileError
			if !errors.As(err, &refused) {
				stopped = fmt.Errorf("sync stopped at %q: %w", f.Path, err)
			}
			// The local check knows the line. Keep it over the general answer.
			if refused != RejectedMarkdown || change.Problem == "" {
				change.Problem = err.Error()
			}
		}
	}
	if stopped != nil {
		return stopped
	}
	if len(failed) > 0 {
		return fmt.Errorf("not published: %s. Fix the problem and run sync again", strings.Join(failed, ", "))
	}
	return nil
}

func (p *Plan) mark(c *Change, status string) {
	if p.Counts == nil {
		p.Counts = map[string]int{}
	}
	if p.Counts[c.Status]--; p.Counts[c.Status] <= 0 {
		delete(p.Counts, c.Status)
	}
	c.Status = status
	p.Counts[status]++
}

func (p *Plan) publish(ctx context.Context, root string, c *Change, req Publication, send Publisher) error {
	if c.sends() {
		data, err := p.read(ctx, root, *c)
		if err != nil {
			return FileError(err.Error())
		}
		// JSON would silently replace invalid bytes.
		if !utf8.Valid(data) || bytes.IndexByte(data, 0) >= 0 {
			return RejectedMarkdown
		}
		text := string(data)
		req.Markdown = &text
	}
	receipt, err := send(ctx, req)
	if err != nil {
		return err
	}
	c.Receipt = receipt
	c.Problem = "" // The server accepted it.
	return nil
}
