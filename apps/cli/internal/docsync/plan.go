package docsync

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"

	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
)

type Source struct {
	Refresh       bool   `json:"refresh,omitempty"`
	Path          string `json:"path"`
	PublishedHash string `json:"publishedHash"`
	GitHash       string `json:"gitHash"`
	State         string `json:"state"`
}

type Change struct {
	Receipt
	Path          string   `json:"path"`
	Status        string   `json:"status"`
	SHA256        string   `json:"sha256,omitempty"`
	Problem       string   `json:"problem,omitempty"`
	PossibleMoves []string `json:"possibleMoves,omitempty"`
}

type Plan struct {
	Commit            string         `json:"commit,omitempty"`
	WorkingTree       bool           `json:"workingTree"`
	Directory         string         `json:"directory"`
	InferredDirectory bool           `json:"inferredDirectory"`
	IncludeReadme     bool           `json:"includeReadme"`
	Files             []Change       `json:"files"`
	Counts            map[string]int `json:"counts"`
}

// sends reports whether publishing this change uploads the file.
func (c Change) sends() bool {
	return slices.Contains([]string{"create", "update", "resume", "confirm"}, c.Status)
}

var digest = regexp.MustCompile("^[0-9a-f]{64}$")

func Preview(ctx context.Context, root string, cfg *config.Sync, working bool, sources []Source) (Plan, error) {
	plan := Plan{WorkingTree: working, InferredDirectory: cfg == nil, Files: []Change{}, Counts: map[string]int{}}
	if cfg == nil {
		cfg = &config.Sync{Directory: "docs"}
	}
	plan.Directory, plan.IncludeReadme = cfg.Directory, cfg.IncludeReadme
	existing := map[string]Source{}
	for _, s := range sources {
		if !safe(s.Path) || existing[s.Path].Path != "" || !digest.MatchString(s.PublishedHash) ||
			s.GitHash != "" && !digest.MatchString(s.GitHash) || !slices.Contains([]string{"synced", "paused", "missing"}, s.State) {
			return Plan{}, errors.New("invalid repository source metadata")
		}
		existing[s.Path] = s
	}
	commit, hashes, ignored, err := scan(ctx, root, *cfg, working, sources)
	if err != nil {
		return Plan{}, err
	}
	plan.Commit = commit
	paths := make([]string, 0, len(existing)+len(hashes)+len(ignored))
	for name := range existing {
		paths = append(paths, name)
	}
	for name := range hashes {
		if existing[name].Path == "" {
			paths = append(paths, name)
		}
	}
	for name := range ignored {
		if existing[name].Path == "" {
			paths = append(paths, name)
		}
	}
	slices.Sort(paths)
	creates := map[string][]string{}
	for _, name := range paths {
		hash := hashes[name]
		status := compare(existing[name], hash, working, ignored[name] || !selected(name, *cfg))
		if status == "create" {
			creates[hash] = append(creates[hash], name)
		}
		plan.Files = append(plan.Files, Change{Path: name, Status: status, SHA256: hash})
		plan.Counts[status]++
	}
	for i, f := range plan.Files {
		if f.Status == "missing" {
			plan.Files[i].PossibleMoves = creates[existing[f.Path].PublishedHash]
		}
		if f.sends() {
			data, err := plan.read(ctx, root, f)
			if err != nil {
				return Plan{}, fmt.Errorf("%q: %w", f.Path, err)
			}
			plan.Files[i].Problem = problem(data)
		}
	}
	return plan, nil
}

func compare(s Source, hash string, working, excluded bool) string {
	if excluded {
		if s.Path != "" {
			return "pause"
		}
		return "excluded"
	}
	if s.Path == "" {
		return "create"
	}
	// Empty Git hash means this file was first published from disk.
	if !working && s.GitHash != s.PublishedHash {
		switch hash {
		case s.PublishedHash:
			return "confirm"
		case s.GitHash:
			return "protected"
		default:
			return "conflict"
		}
	}
	if hash == "" {
		return "missing"
	}
	if hash != s.PublishedHash || s.Refresh {
		return "update"
	}
	if s.State != "synced" {
		return "resume"
	}
	return "unchanged"
}
