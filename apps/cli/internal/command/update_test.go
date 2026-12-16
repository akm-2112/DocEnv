package command

import (
	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
	"strings"
	"testing"
)

func TestRejectAccidentalClear(t *testing.T) {
	for _, input := range []string{"", "null", "[]", "[null]", "[{}]", `{"body":[]}`, `[{"type":"paragraph"}] []`, strings.Repeat(" ", auth.MaxUpdateBytes+1)} {
		if _, err := sectionBody(strings.NewReader(input), "-", false); err == nil {
			t.Fatal("accepted invalid or empty body")
		}
	}
}
