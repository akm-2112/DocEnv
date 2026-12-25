// Package agents plans repository-local documentation integrations.
package agents

import (
	"embed"
	"errors"
	"fmt"
	"os"
	"strings"
)

//go:embed assets
var assets embed.FS

const start = "<!-- docenv:start -->"
const end = "<!-- docenv:end -->"
const block = start + "\n## DocEnv\n\nFor documentation tasks, read .docenv/instructions.md and follow the relevant project template.\n" + end

type Change struct {
	Path          string `json:"path"`
	Action        string `json:"action"`
	Proposed      string `json:"proposed,omitempty"`
	before, after string
	info          os.FileInfo
}

func Plan(root string, choices []string) ([]Change, error) {
	selected := map[string]bool{}
	for _, choice := range choices {
		switch choice {
		case "codex", "claude", "generic", "templates":
			selected[choice] = true
		default:
			return nil, errors.New("choose codex, claude, generic or templates")
		}
	}
	var changes []Change
	add := func(path, asset string) error {
		old, info, err := read(root, path)
		if err != nil {
			return err
		}
		c := Change{Path: path, before: old, info: info, Action: "create"}
		if asset == "" {
			if err := c.merge(); err != nil {
				return err
			}
		} else {
			data, err := assets.ReadFile("assets/" + asset)
			if err != nil {
				return err
			}
			c.after = string(data)
			c.Proposed = c.after
			if info != nil {
				c.Action = "conflict"
			}
		}
		if info != nil && old == c.after {
			c.Action = "unchanged"
			c.Proposed = ""
		}
		changes = append(changes, c)
		return nil
	}
	if err := add(".docenv/standard.md", "standard.md"); err != nil {
		return nil, err
	}
	files, err := assets.ReadDir("assets/templates")
	if err != nil {
		return nil, err
	}
	for _, f := range files {
		if err := add(".docenv/templates/"+f.Name(), "templates/"+f.Name()); err != nil {
			return nil, err
		}
	}
	if selected["codex"] || selected["generic"] || selected["claude"] {
		if err := add(".docenv/instructions.md", "instructions.md"); err != nil {
			return nil, err
		}
	}
	if selected["codex"] || selected["generic"] {
		if err := add("AGENTS.md", ""); err != nil {
			return nil, err
		}
	}
	if selected["claude"] {
		if err := add("CLAUDE.md", ""); err != nil {
			return nil, err
		}
	}
	for _, tool := range []string{"codex", "claude"} {
		if selected[tool] {
			dir := ".agents"
			if tool == "claude" {
				dir = ".claude"
			}
			if err := add(dir+"/skills/docenv/SKILL.md", "docenv/SKILL.md"); err != nil {
				return nil, err
			}
		}
	}
	return changes, nil
}

func (c *Change) merge() error {
	old := c.before
	nl := "\n"
	if strings.Contains(old, "\r\n") {
		nl = "\r\n"
	}
	c.Proposed = strings.ReplaceAll(block, "\n", nl)
	i, j := strings.Index(old, start), strings.Index(old, end)
	if i < 0 && j < 0 {
		c.after = old
		if old != "" {
			c.Action = "append"
			if !strings.HasSuffix(old, "\n") {
				c.after += nl
			}
			c.after += nl
		}
		c.after += c.Proposed + nl
		return nil
	}
	if i < 0 || j < i || strings.Count(old, start) != 1 || strings.Count(old, end) != 1 ||
		(i > 0 && old[i-1] != '\n') || old[j-1] != '\n' ||
		(j+len(end) < len(old) && !strings.HasPrefix(old[j+len(end):], nl)) {
		return fmt.Errorf("ambiguous DocEnv markers in %s. Repair them before setup", c.Path)
	}
	c.Action = "conflict"
	c.after = old[:i] + c.Proposed + old[j+len(end):]
	return nil
}
