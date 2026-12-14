// Package output formats results without depending on Cobra or a terminal.
package output

import (
	"encoding/json"
	"fmt"
	"io"
)

func Version(w io.Writer, version string, asJSON bool) error {
	if asJSON {
		return json.NewEncoder(w).Encode(struct {
			Version string `json:"version"`
		}{Version: version})
	}
	_, err := fmt.Fprintln(w, "docenv", version)
	return err
}
