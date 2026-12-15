package output

import (
	"encoding/json"
	"fmt"
	"io"
	"time"

	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
)

func SignedIn(w io.Writer, server string, identity auth.Identity, asJSON bool) error {
	if asJSON {
		return json.NewEncoder(w).Encode(struct {
			Server string `json:"server"`
			auth.Identity
		}{server, identity})
	}
	_, err := fmt.Fprintf(w, "Signed in as %s\nServer   %s\nExpires  %s\n", identity.Name, server, identity.ExpiresAt.UTC().Format(time.RFC3339))
	return err
}

func SignedOut(w io.Writer, server string, asJSON bool) error {
	if asJSON {
		return json.NewEncoder(w).Encode(struct {
			Server   string `json:"server"`
			SignedIn bool   `json:"signedIn"`
		}{server, false})
	}
	_, err := fmt.Fprintf(w, "Signed out locally from %s\n", server)
	return err
}
