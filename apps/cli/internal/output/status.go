package output

import (
	"encoding/json"
	"fmt"
	"io"
	"strings"

	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
)

// Status describes only the local mapping. Authentication and access require
// an authoritative response from the configured server.
func Status(w io.Writer, root string, c *config.Config, asJSON bool) error {
	if asJSON {
		return json.NewEncoder(w).Encode(struct {
			Root       string         `json:"root"`
			Configured bool           `json:"configured"`
			Config     *config.Config `json:"config,omitempty"`
		}{Root: root, Configured: c != nil, Config: c})
	}
	var out strings.Builder
	fmt.Fprintf(&out, "DocEnv · Local configuration\n\nWorktree       %s\n", root)
	if c == nil {
		fmt.Fprintf(&out, "Not configured. No %s at the worktree root.\n", config.Path)
	} else {
		fmt.Fprintf(&out, "Server         %s\nProject ID     %s\nRepository ID  %s\n", c.Server, c.ProjectID, c.RepositoryID)
		if len(c.RelatedProjects) > 0 {
			fmt.Fprintf(&out, "Related        %s\n", strings.Join(c.RelatedProjects, ", "))
		}
		if c.Sync == nil {
			out.WriteString("Sync           Not configured\n")
		} else {
			fmt.Fprintf(&out, "Sync folder    %s\nSync branch    %s\nRoot README    %t\n", c.Sync.Directory, c.Sync.Branch, c.Sync.IncludeReadme)
		}
		mode := "Inherit project setting"
		if c.Documentation != nil {
			mode = c.Documentation.UpdateMode
		}
		fmt.Fprintf(&out, "Doc updates    %s\n", mode)
	}
	_, err := io.WriteString(w, out.String())
	return err
}
