package command

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"

	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
	"github.com/spf13/cobra"
)

func sectionBody(input io.Reader, path string, clear bool) ([]json.RawMessage, error) {
	if clear {
		return []json.RawMessage{}, nil
	}
	if path != "-" {
		file, err := os.Open(path)
		if err != nil {
			return nil, errors.New("cannot open section body file")
		}
		defer file.Close()
		input = file
	}
	raw, err := io.ReadAll(io.LimitReader(input, auth.MaxUpdateBytes+1))
	if err != nil || len(raw) > auth.MaxUpdateBytes {
		return nil, errors.New("cannot read section body or input exceeds 1 MiB")
	}
	var body []json.RawMessage
	if json.Unmarshal(raw, &body) != nil || body == nil {
		return nil, errors.New("expected a JSON array of editor blocks from the section body")
	}
	if len(body) == 0 {
		return nil, errors.New("use --clear to intentionally empty a section")
	}
	for _, block := range body {
		var node struct{ Type string }
		if json.Unmarshal(block, &node) != nil || node.Type == "" {
			return nil, errors.New("each editor block needs a type")
		}
	}
	return body, nil
}

func newUpdate() *cobra.Command {
	var section, version, path string
	var clear bool
	cmd := &cobra.Command{
		Use: "update <document-id>", Short: "Replace one section body at a reviewed live version",
		Long: "Replace the entire body up to the next heading. Supply the liveVersion from docs read --section --json. A conflict stops the write.",
		Args: cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			if clear == (path != "") {
				return errors.New("choose --file <path> or --clear")
			}
			body, err := sectionBody(cmd.InOrStdin(), path, clear)
			if err != nil {
				return err
			}
			d, err := projectDocuments()
			if err != nil {
				return err
			}
			result, err := d.UpdateSection(cmd.Context(), args[0], section, version, body)
			if err != nil {
				return err
			}
			out := cmd.OutOrStdout()
			if asJSON, _ := cmd.Flags().GetBool("json"); asJSON {
				return json.NewEncoder(out).Encode(result)
			}
			if result.Changed {
				_, err = fmt.Fprintf(out, "Updated section at live version %s (revision %s)\n", result.LiveVersion, result.RevisionID)
			} else {
				_, err = fmt.Fprintf(out, "Unchanged at live version %s\n", result.LiveVersion)
			}
			return err
		}}
	cmd.Flags().StringVar(&section, "section", "", "Stable heading ID")
	cmd.Flags().StringVar(&version, "expected-live-version", "", "Reviewed document liveVersion")
	cmd.Flags().StringVar(&path, "file", "", "JSON array of replacement blocks, or - for stdin")
	cmd.Flags().BoolVar(&clear, "clear", false, "Remove the entire section body, keeping the heading")
	cmd.MarkFlagRequired("section")
	cmd.MarkFlagRequired("expected-live-version")
	cmd.MarkFlagsMutuallyExclusive("file", "clear")
	return cmd
}
