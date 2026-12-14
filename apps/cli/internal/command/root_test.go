package command_test

import (
	"bytes"
	"encoding/json"
	"io"
	"strings"
	"testing"

	"github.com/akm-2112/DocEnv/apps/cli/internal/command"
)

func run(t *testing.T, args ...string) (string, error) {
	t.Helper()
	root := command.NewRoot("1.2.3")
	var stdout, stderr bytes.Buffer
	root.SetOut(&stdout)
	root.SetErr(&stderr)
	root.SetIn(strings.NewReader(""))
	root.SetArgs(append([]string{}, args...))
	err := root.Execute()
	if stderr.Len() != 0 {
		t.Fatalf("unexpected command diagnostics: %s", stderr.String())
	}
	return stdout.String(), err
}

func TestHelp(t *testing.T) {
	for _, args := range [][]string{nil, {"--help"}, {"help"}} {
		got, err := run(t, args...)
		if err != nil || !strings.Contains(got, "Usage:") || !strings.Contains(got, "version") {
			t.Errorf("%v: output %q, error %v", args, got, err)
		}
	}
	got, err := run(t, "version", "--help")
	if err != nil || !strings.Contains(got, "--json") {
		t.Errorf("version help: output %q, error %v", got, err)
	}
}

func TestVersion(t *testing.T) {
	for _, arg := range []string{"version", "--version", "-v"} {
		got, err := run(t, arg)
		if err != nil || got != "docenv 1.2.3\n" {
			t.Errorf("%s: output %q, error %v", arg, got, err)
		}
	}
}

func TestVersionJSON(t *testing.T) {
	got, err := run(t, "version", "--json")
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]string
	if err := json.Unmarshal([]byte(got), &fields); err != nil || len(fields) != 1 || fields["version"] != "1.2.3" {
		t.Fatalf("unexpected JSON output %q, error %v", got, err)
	}
}

func TestInvalidInput(t *testing.T) {
	for _, args := range [][]string{{"unknown"}, {"version", "extra"}, {"version", "--invalid"}} {
		if got, err := run(t, args...); err == nil || got != "" {
			t.Errorf("%v: expected error and empty stdout, got %q, %v", args, got, err)
		}
	}
}

type closedOutput struct{}

func (closedOutput) Write([]byte) (int, error) { return 0, io.ErrClosedPipe }

func TestOutputFailure(t *testing.T) {
	for _, args := range [][]string{{"version"}, {"version", "--json"}} {
		root := command.NewRoot("dev")
		root.SetArgs(args)
		root.SetOut(closedOutput{})
		if err := root.Execute(); err == nil {
			t.Errorf("%v: expected a write error", args)
		}
	}
}
