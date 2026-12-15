package command

import (
	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
	"github.com/akm-2112/DocEnv/apps/cli/internal/output"
	"github.com/akm-2112/DocEnv/apps/cli/internal/repository"
	"github.com/spf13/cobra"
)

func newStatus() *cobra.Command {
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "status",
		Short: "Show local project settings without contacting the server",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			root, err := repository.Root(".")
			if err != nil {
				return err
			}
			settings, err := config.Load(root)
			if err != nil {
				return err
			}
			return output.Status(cmd.OutOrStdout(), root, settings, asJSON)
		},
	}
	cmd.Flags().BoolVar(&asJSON, "json", false, "Print local status as JSON")
	return cmd
}
