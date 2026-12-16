// Package command defines the DocEnv terminal interface.
package command

import "github.com/spf13/cobra"

func NewRoot(version string) *cobra.Command {
	root := &cobra.Command{
		Use:           "docenv",
		Short:         "DocEnv CLI for self-hosted documentation workspaces",
		Version:       version,
		SilenceErrors: true,
		SilenceUsage:  true,
		Args:          cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			return cmd.Help()
		},
	}
	root.SetVersionTemplate("docenv {{.Version}}\n")
	root.CompletionOptions.DisableDefaultCmd = true
	root.AddCommand(newVersion(version), newStatus(), newSync(), newInit(), newAgents(), newDocs(), newMCP(version),
		authCommand("login", "Sign in with a personal token or SSH key"),
		authCommand("whoami", "Check your saved login with DocEnv"),
		authCommand("logout", "Remove the saved login locally without revoking the token"),
	)
	return root
}
