package command

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"

	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
	"github.com/akm-2112/DocEnv/apps/cli/internal/docsync"
	"github.com/akm-2112/DocEnv/apps/cli/internal/repository"
	"github.com/spf13/cobra"
)

func newSync() *cobra.Command {
	var dry, working, asJSON, quiet bool
	cmd := &cobra.Command{
		Use: "sync", Short: "Publish repository Markdown or preview changes", Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			root, err := repository.Root(".")
			if err != nil {
				return err
			}
			c, err := config.Load(root)
			if err != nil {
				return err
			}
			if c == nil {
				return errors.New("no repository settings. Run docenv init")
			}
			server, err := auth.ParseServer(c.Server)
			if err != nil {
				return err
			}
			docs, err := server.Documents(c.ProjectID)
			if err != nil {
				return err
			}
			preview, err := docs.Sources(cmd.Context(), c.RepositoryID)
			if err != nil {
				return err
			}
			plan, err := docsync.Preview(cmd.Context(), root, c.Sync, working, preview.Sources)
			if err != nil {
				return err
			}
			var failed error
			mode := "Dry run"
			if !dry && !preview.CanPublish {
				return errors.New("preview only: publishing requires project Edit access and sync:publish on this credential")
			}
			if !dry {
				mode = "Sync"
				failed = plan.Publish(cmd.Context(), root, preview.Sources, func(ctx context.Context, p docsync.Publication) (docsync.Receipt, error) {
					return docs.Publish(ctx, c.RepositoryID, p)
				})
			}
			if quiet {
				return failed
			}
			out := cmd.OutOrStdout()
			if asJSON {
				return errors.Join(json.NewEncoder(out).Encode(struct {
					docsync.Plan
					CanPublish bool `json:"canPublish"`
				}{plan, preview.CanPublish}), failed)
			}
			source := "working tree"
			if !working {
				source = "HEAD " + plan.Commit
			}
			fmt.Fprintf(out, "%s · %s · %q\n", mode, source, plan.Directory+"/")
			if dry {
				if preview.CanPublish {
					fmt.Fprintln(out, "Publish permission granted.")
				} else {
					fmt.Fprintln(out, "Preview only. Publishing requires Edit access and sync:publish.")
				}
			}
			if plan.InferredDirectory {
				fmt.Fprintln(out, "Sync is unconfigured. Using docs/ for this preview only.")
			}
			if !plan.IncludeReadme {
				fmt.Fprintln(out, "Root README.md is outside the selection.")
			}
			problems := 0
			for _, file := range plan.Files {
				fmt.Fprintf(out, "  %-10s %q\n", file.Status, file.Path)
				if file.DocumentID != "" {
					fmt.Fprintf(out, "               %s/projects/%s?document=%s\n", server.String(), c.ProjectID, file.DocumentID)
				}
				for _, to := range file.PossibleMoves {
					fmt.Fprintf(out, "               possible move to %q\n", to)
				}
				if file.Problem != "" {
					problems++
					fmt.Fprintf(out, "               ! %s\n", file.Problem)
				}
			}
			fmt.Fprintf(out, "%d files", len(plan.Files))
			for _, status := range slices.Sorted(maps.Keys(plan.Counts)) {
				fmt.Fprintf(out, " · %d %s", plan.Counts[status], status)
			}
			if dry {
				fmt.Fprint(out, " · Nothing published.")
			}
			fmt.Fprintln(out)
			if dry && problems == 1 {
				fmt.Fprintln(out, "1 file would probably be rejected. Fix the line marked with ! or exclude the file in .docenvignore.")
			} else if dry && problems > 1 {
				fmt.Fprintf(out, "%d files would probably be rejected. Fix the lines marked with ! or exclude the files in .docenvignore.\n", problems)
			}
			return failed
		}}
	cmd.Flags().BoolVar(&dry, "dry-run", false, "Preview changes without publishing")
	cmd.Flags().BoolVar(&working, "working-tree", false, "Use files on disk, including untracked Markdown, instead of HEAD")
	cmd.Flags().BoolVar(&asJSON, "json", false, "Print the plan as JSON")
	cmd.Flags().BoolVar(&quiet, "quiet", false, "Suppress the preview")
	cmd.Flags().Bool("no-color", false, "Use plain text (default)")
	cmd.MarkFlagsMutuallyExclusive("json", "quiet")
	return cmd
}
