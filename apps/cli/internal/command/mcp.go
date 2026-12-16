package command

import (
	"errors"

	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
	"github.com/akm-2112/DocEnv/apps/cli/internal/mcpserver"
	"github.com/akm-2112/DocEnv/apps/cli/internal/repository"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/spf13/cobra"
)

func newMCP(version string) *cobra.Command {
	var dir string
	var writes bool
	cmd := &cobra.Command{Use: "mcp", Short: "Serve DocEnv tools over standard input and output", Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			root, err := repository.Root(dir)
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
			server, err := mcpserver.New(*c, version, writes)
			if err != nil {
				return err
			}
			return server.Run(cmd.Context(), &mcp.StdioTransport{MaxLineLength: 2 << 20})
		}}
	cmd.Flags().StringVar(&dir, "repo", ".", "Configured Git worktree")
	cmd.Flags().BoolVar(&writes, "allow-writes", false, "Expose version-checked primary project section updates")
	return cmd
}
