package command

import (
	"github.com/akm-2112/DocEnv/apps/cli/internal/output"
	"github.com/spf13/cobra"
)

func newVersion(version string) *cobra.Command {
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "version",
		Short: "Show the installed CLI version",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			return output.Version(cmd.OutOrStdout(), version, asJSON)
		},
	}
	cmd.Flags().BoolVar(&asJSON, "json", false, "Print the version as JSON")
	return cmd
}
