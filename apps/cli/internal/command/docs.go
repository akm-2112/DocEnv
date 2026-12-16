package command

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"unicode"

	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
	"github.com/akm-2112/DocEnv/apps/cli/internal/repository"
	"github.com/spf13/cobra"
)

func projectDocuments() (auth.Documents, error) {
	root, err := repository.Root(".")
	if err != nil {
		return auth.Documents{}, err
	}
	c, err := config.Load(root)
	if err != nil {
		return auth.Documents{}, err
	}
	if c == nil {
		return auth.Documents{}, errors.New("no repository settings. Run docenv init")
	}
	server, err := auth.ParseServer(c.Server)
	if err != nil {
		return auth.Documents{}, err
	}
	return server.Documents(c.ProjectID)
}

// Strip control sequences from untrusted document text displayed in a terminal.
func printable(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsControl(r) && r != '\n' && r != '\t' {
			return -1
		}
		return r
	}, s)
}

func newDocs() *cobra.Command {
	var asJSON, quiet bool
	var fields string
	docs := &cobra.Command{Use: "docs", Short: "Read documents and update sections in the configured project"}
	docs.PersistentFlags().BoolVar(&asJSON, "json", false, "Return structured JSON")
	docs.PersistentFlags().BoolVar(&quiet, "quiet", false, "Suppress output (updates still write)")
	docs.PersistentFlags().Bool("no-color", false, "Use plain text (default)")
	docs.MarkFlagsMutuallyExclusive("json", "quiet")
	docs.PersistentPreRun = func(cmd *cobra.Command, _ []string) {
		if quiet {
			cmd.SetOut(io.Discard)
		}
	}
	list := &cobra.Command{Use: "list", Short: "List document IDs, titles and effective access", Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			var keys []string
			if cmd.Flags().Changed("fields") {
				if !asJSON {
					return errors.New("--fields requires --json")
				}
				for _, field := range strings.Split(fields, ",") {
					key := strings.TrimSpace(field)
					if key != "id" && key != "title" && key != "aiAccess" {
						return errors.New("choose fields from id, title and aiAccess")
					}
					keys = append(keys, key)
				}
			}
			d, err := projectDocuments()
			if err != nil {
				return err
			}
			rows, err := d.List(cmd.Context())
			if err != nil {
				return err
			}
			out := cmd.OutOrStdout()
			if asJSON {
				if len(keys) == 0 {
					return json.NewEncoder(out).Encode(rows)
				}
				selected := make([]map[string]string, len(rows))
				for i, row := range rows {
					values := map[string]string{"id": row.ID, "title": row.Title, "aiAccess": row.Access}
					selected[i] = map[string]string{}
					for _, key := range keys {
						selected[i][key] = values[key]
					}
				}
				return json.NewEncoder(out).Encode(selected)
			}
			if len(rows) == 0 {
				fmt.Fprintln(out, "No documents in this project.")
			}
			for _, row := range rows {
				fmt.Fprintf(out, "%s  %-5s  %s\n", row.ID, row.Access, printable(row.Title))
			}
			return nil
		}}
	list.Flags().StringVar(&fields, "fields", "", "Comma-separated JSON fields (id,title,aiAccess)")
	search := &cobra.Command{Use: "search <query>", Short: "Find matching titles and passages", Args: cobra.MinimumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			d, err := projectDocuments()
			if err != nil {
				return err
			}
			hits, err := d.Search(cmd.Context(), strings.Join(args, " "))
			if err != nil {
				return err
			}
			out := cmd.OutOrStdout()
			if asJSON {
				return json.NewEncoder(out).Encode(hits)
			}
			if len(hits.Results) == 0 {
				fmt.Fprintln(out, "No matches.")
			}
			for _, row := range hits.Results {
				fmt.Fprintf(out, "%s  %s\n", row.ID, printable(row.Title))
				if row.Snippet != nil {
					fmt.Fprintf(out, "  %s\n", printable(*row.Snippet))
				}
			}
			if hits.HasMore {
				fmt.Fprintln(out, "More matches available. Narrow your search.")
			}
			return nil
		}}
	docs.AddCommand(list, search, newRead(false), newRead(true), newUpdate())
	return docs
}
