package command

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"

	"github.com/akm-2112/DocEnv/apps/cli/internal/agents"
	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
	"github.com/akm-2112/DocEnv/apps/cli/internal/repository"
	"github.com/spf13/cobra"
)

func newAgents() *cobra.Command {
	root := &cobra.Command{Use: "agents", Short: "Manage repository documentation integrations"}
	var s setup
	install := &cobra.Command{
		Use: "install <codex|claude|generic|templates>...", Short: "Preview and install bundled templates and optional agent instructions",
		Args: cobra.MinimumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			dir, err := repository.Root(".")
			if err != nil {
				return err
			}
			c, err := config.Load(dir)
			if err != nil {
				return err
			}
			if c == nil {
				return fmt.Errorf("run docenv init to configure this repository first")
			}
			changes, err := agents.Plan(dir, args)
			if err != nil {
				return err
			}
			return s.existingAgents(dir, prompt{bufio.NewReader(cmd.InOrStdin()), cmd.OutOrStdout()}, changes)
		}}
	install.Flags().BoolVar(&s.dryRun, "dry-run", false, "Show changes without saving")
	install.Flags().BoolVar(&s.asJSON, "json", false, "Preview changes without prompting or writing")
	root.AddCommand(install)
	return root
}

func (p prompt) review(changes []agents.Change, dryRun, creatingConfig bool) (bool, error) {
	changed := creatingConfig
	for _, c := range changes {
		if _, err := fmt.Fprintf(p.out, "\n%s  %s\n%s\n", c.Action, c.Path, c.Proposed); err != nil {
			return false, err
		}
		if c.Action != "unchanged" {
			changed = true
		}
	}
	if dryRun || !changed {
		return false, nil
	}
	for _, c := range changes {
		if c.Action != "conflict" {
			continue
		}
		target := c.Path
		if target == "AGENTS.md" || target == "CLAUDE.md" {
			target = "the edited DocEnv block in " + target
		}
		answer, err := p.ask("\nReplace " + target + " with the preview above? [y/N] ")
		if err != nil {
			return false, err
		}
		if !yes(answer) {
			_, err = fmt.Fprintln(p.out, "Cancelled. No files changed.")
			return false, err
		}
	}
	return true, nil
}

func (s setup) existingAgents(root string, p prompt, changes []agents.Change) error {
	if s.asJSON {
		return json.NewEncoder(p.out).Encode(map[string]any{"root": root, "configured": true, "files": changes})
	}
	proceed, err := p.review(changes, s.dryRun, false)
	if err != nil || !proceed {
		return err
	}
	answer, err := p.ask("\nApply these repository changes? [y/N] ")
	if err != nil {
		return err
	}
	if !yes(answer) {
		_, err = fmt.Fprintln(p.out, "Cancelled. No files changed.")
		return err
	}
	return installAgents(root, p.out, changes)
}

func installAgents(root string, out io.Writer, changes []agents.Change) error {
	if err := agents.Apply(root, changes); err != nil {
		return fmt.Errorf("setup incomplete. Check git status and rerun setup: %w", err)
	}
	_, err := fmt.Fprintln(out, "Installed documentation files. Review git status before committing.")
	return err
}
