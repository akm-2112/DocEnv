package command

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/akm-2112/DocEnv/apps/cli/internal/agents"
	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
	"github.com/akm-2112/DocEnv/apps/cli/internal/output"
	"github.com/akm-2112/DocEnv/apps/cli/internal/repository"
	"github.com/spf13/cobra"
	"golang.org/x/term"
)

type setup struct {
	agents          []string
	server, project string
	dryRun, asJSON  bool
}

func newInit() *cobra.Command {
	var s setup
	cmd := &cobra.Command{
		Use: "init", Short: "Choose a project and preview the repository configuration",
		Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error { return s.run(cmd) },
	}
	cmd.Flags().StringSliceVar(&s.agents, "agents", nil, "Optional integrations (codex,claude,generic or templates)")
	cmd.Flags().StringVar(&s.server, "server", "", "DocEnv web URL")
	cmd.Flags().StringVar(&s.project, "project", "", "Select an accessible project by ID")
	cmd.Flags().BoolVar(&s.dryRun, "dry-run", false, "Preview without saving anything")
	cmd.Flags().BoolVar(&s.asJSON, "json", false, "Preview only, without prompts (requires --server and --project for new mappings)")
	return cmd
}

type prompt struct {
	reader *bufio.Reader
	out    io.Writer
}

func (p prompt) ask(label string) (string, error) {
	if _, err := fmt.Fprint(p.out, label); err != nil {
		return "", err
	}
	line, err := p.reader.ReadString('\n')
	if errors.Is(err, io.EOF) {
		return "", errors.New("input ended before confirmation. No configuration saved")
	}
	return strings.TrimSpace(line), err
}

func (s setup) run(cmd *cobra.Command) error {
	root, err := repository.Root(".")
	if err != nil {
		return err
	}
	existing, err := config.Load(root)
	if err != nil {
		return err
	}
	out := cmd.OutOrStdout()
	p := prompt{bufio.NewReader(cmd.InOrStdin()), out}
	var changes []agents.Change
	if len(s.agents) > 0 {
		changes, err = agents.Plan(root, s.agents)
		if err != nil {
			return err
		}
	}
	if existing != nil {
		if s.project != "" && s.project != existing.ProjectID || s.server != "" && strings.TrimRight(s.server, "/") != strings.TrimRight(existing.Server, "/") {
			return errors.New("repository already mapped to a different server or project. Run docenv status")
		}
		if len(changes) > 0 {
			return s.existingAgents(root, p, changes)
		}
		if existing.Sync == nil && !s.asJSON && !piped(cmd.InOrStdin()) {
			return s.addSync(root, p, *existing)
		}
		if !s.asJSON {
			fmt.Fprintln(out, "Already configured. No files changed.")
		}
		return output.Status(out, root, existing, s.asJSON)
	}
	if s.asJSON && (s.server == "" || s.project == "") {
		return errors.New("JSON preview requires --server and --project")
	}

	if !s.asJSON {
		fmt.Fprintf(out, "DocEnv · Set up %s\nWorktree: %s\n", filepath.Base(root), root)
	}
	if s.server == "" {
		s.server, err = p.ask("DocEnv web URL: ")
		if err != nil {
			return err
		}
	}
	server, err := auth.ParseServer(s.server)
	if err != nil {
		return err
	}
	token, err := server.Token()
	signingIn := errors.Is(err, auth.ErrSignedOut)
	if signingIn && !s.asJSON {
		token, err = readToken(cmd, server, false, false)
	}
	if err != nil {
		return err
	}
	identity, err := server.Verify(cmd.Context(), token)
	if err != nil {
		return err
	}
	projects, err := server.Projects(cmd.Context(), token)
	if err != nil {
		return err
	}
	if !s.asJSON {
		fmt.Fprintf(out, "Signed in as %s on %s\n", identity.Name, server)
	}
	selected, err := p.chooseProject(projects, s.project)
	if err != nil {
		return err
	}
	c, err := config.New(server.String(), selected.ID)
	if err != nil {
		return err
	}
	if !s.asJSON {
		c.Sync, err = p.syncSettings(root)
		if err != nil {
			return err
		}
	}
	skipped := false
	if !s.asJSON && len(s.agents) == 0 && !piped(cmd.InOrStdin()) {
		s.agents, err = p.chooseAgents(root)
		if err != nil {
			return err
		}
		skipped = len(s.agents) == 0
		if !skipped {
			changes, err = agents.Plan(root, s.agents)
			if err != nil {
				return err
			}
		}
	}
	preview, err := c.Preview()
	if err != nil {
		return err
	}
	if s.asJSON {
		return json.NewEncoder(out).Encode(struct {
			Root       string          `json:"root"`
			Configured bool            `json:"configured"`
			Preview    config.Config   `json:"preview"`
			Project    auth.Project    `json:"project"`
			Files      []agents.Change `json:"files,omitempty"`
		}{root, false, c, selected, changes})
	}
	if _, err := fmt.Fprintf(out, "\nProject: %s (AI %s)\nPreview of %s\n%s\nNo documents will be uploaded.\n", selected.Name, selected.Access, config.Path, preview); err != nil {
		return err
	}
	if len(changes) > 0 {
		proceed, err := p.review(changes, s.dryRun, true)
		if err != nil || !proceed {
			return err
		}
	}
	if s.dryRun {
		return nil
	}
	label := "Create .docenv/config.json? [y/N] "
	if signingIn {
		label = "Save login and create .docenv/config.json? [y/N] "
	}
	if len(changes) > 0 {
		label = "Save the previewed setup including documentation files? [y/N] "
		if signingIn {
			label = "Save login and the previewed setup including documentation files? [y/N] "
		}
	}
	answer, err := p.ask(label)
	if err != nil {
		return err
	}
	if !yes(answer) {
		_, err = fmt.Fprintln(out, "Cancelled. No files changed.")
		return err
	}
	if signingIn {
		if err := server.Save(token); err != nil {
			return err
		}
	}
	if err := c.Create(root); err != nil {
		return err
	}
	_, err = fmt.Fprintf(out, "Created %s for %s. Run docenv status to inspect it.\n", config.Path, selected.Name)
	if err == nil && len(changes) > 0 {
		return installAgents(root, out, changes)
	}
	if err == nil && skipped {
		_, err = fmt.Fprintln(out, "Add the skill later with docenv agents install codex claude.")
	}
	return err
}

// Scripts that pipe answers use --agents instead of an extra question.
func piped(in io.Reader) bool {
	file, ok := in.(*os.File)
	return ok && !term.IsTerminal(int(file.Fd()))
}

func (p prompt) chooseAgents(root string) ([]string, error) {
	choices := []struct {
		label  string
		agents []string
	}{
		{"Claude Code and Codex", []string{"claude", "codex"}},
		{"Claude Code only", []string{"claude"}},
		{"Codex only", []string{"codex"}},
		{"Writing standard and templates only", []string{"templates"}},
		{"Skip", nil},
	}
	_, claude := os.Lstat(filepath.Join(root, "CLAUDE.md"))
	_, codex := os.Lstat(filepath.Join(root, "AGENTS.md"))
	recommended := 1
	if claude == nil && codex != nil {
		recommended = 2
	} else if codex == nil && claude != nil {
		recommended = 3
	}
	fmt.Fprintln(p.out, "\nAdd the DocEnv skill and writing standard?")
	for i, choice := range choices {
		note := ""
		if i+1 == recommended {
			note = " (recommended)"
		}
		fmt.Fprintf(p.out, "  %d. %s%s\n", i+1, choice.label, note)
	}
	for {
		line, err := p.ask(fmt.Sprintf("Select a number [%d]: ", recommended))
		if err != nil {
			return nil, err
		}
		if line == "" {
			return choices[recommended-1].agents, nil
		}
		if n, err := strconv.Atoi(line); err == nil && n >= 1 && n <= len(choices) {
			return choices[n-1].agents, nil
		}
		fmt.Fprintf(p.out, "Enter a number from 1 to %d.\n", len(choices))
	}
}

func yes(answer string) bool {
	return strings.EqualFold(answer, "y") || strings.EqualFold(answer, "yes")
}

func (p prompt) chooseProject(projects []auth.Project, id string) (auth.Project, error) {
	if len(projects) == 0 {
		return auth.Project{}, errors.New("no accessible projects. Check your token scope and project membership")
	}
	if id != "" {
		for _, project := range projects {
			if project.ID == id {
				return project, nil
			}
		}
		return auth.Project{}, errors.New("requested project unavailable for this login")
	}
	fmt.Fprintln(p.out, "\nAvailable projects")
	for i, project := range projects {
		fmt.Fprintf(p.out, "  %d. %s  [AI %s]  %s\n", i+1, project.Name, project.Access, project.ID)
	}
	for {
		line, err := p.ask("Select project number: ")
		if err != nil {
			return auth.Project{}, err
		}
		n, err := strconv.Atoi(line)
		if err == nil && n >= 1 && n <= len(projects) {
			return projects[n-1], nil
		}
		fmt.Fprintf(p.out, "Enter a number from 1 to %d.\n", len(projects))
	}
}

// Setup can be finished later, so a repository connected without a sync folder
// gets the question again.
func (s setup) addSync(root string, p prompt, current config.Config) error {
	fmt.Fprintln(p.out, "Already configured, but no sync folder is set.")
	sync, err := p.syncSettings(root)
	if err != nil {
		return err
	}
	if sync == nil {
		_, err = fmt.Fprintln(p.out, "No files changed.")
		return err
	}
	updated := current
	updated.Sync = sync
	preview, err := updated.Preview()
	if err != nil {
		return err
	}
	if _, err := fmt.Fprintf(p.out, "\nPreview of %s\n%s\nNo documents will be uploaded.\n", config.Path, preview); err != nil || s.dryRun {
		return err
	}
	answer, err := p.ask("Update " + config.Path + "? [y/N] ")
	if err != nil {
		return err
	}
	if !yes(answer) {
		_, err = fmt.Fprintln(p.out, "Cancelled. No files changed.")
		return err
	}
	if err := updated.Replace(root, current); err != nil {
		return err
	}
	_, err = fmt.Fprintf(p.out, "Updated %s. Run docenv sync --dry-run to preview.\n", config.Path)
	return err
}

func (p prompt) syncSettings(root string) (*config.Sync, error) {
	label, found := "Sync folder relative to the repository [Enter to defer]: ", ""
	if info, err := os.Lstat(filepath.Join(root, "docs")); err == nil && info.IsDir() {
		label, found = "Sync folder relative to the repository, or skip [docs]: ", "docs"
	}
	dir, err := p.ask(label)
	if err != nil {
		return nil, err
	}
	if dir == "" {
		dir = found
	}
	if dir == "" || strings.EqualFold(dir, "skip") {
		return nil, nil
	}
	branch, err := p.ask("Sync branch [main]: ")
	if err != nil {
		return nil, err
	}
	if branch == "" {
		branch = "main"
	}
	include, err := p.ask("Include root README.md? [y/N] ")
	if err != nil {
		return nil, err
	}
	return &config.Sync{Directory: strings.TrimRight(dir, "/"), Branch: branch, IncludeReadme: yes(include)}, nil
}
