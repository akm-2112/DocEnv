// Package repository locates the Git worktree containing the caller.
package repository

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
)

// Root lets Git resolve nested repositories, submodules and linked worktrees.
func Root(dir string) (string, error) {
	cmd := exec.Command("git", "rev-parse", "--show-toplevel")
	cmd.Dir = dir
	// A parent Git hook may have exported a different repository's paths.
	for _, entry := range os.Environ() {
		key, _, _ := strings.Cut(entry, "=")
		switch key {
		case "GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE":
			continue
		}
		cmd.Env = append(cmd.Env, entry)
	}
	out, err := cmd.Output()
	if errors.Is(err, exec.ErrNotFound) {
		return "", errors.New("Git is required to locate the repository")
	}
	if err != nil {
		var exit *exec.ExitError
		if errors.As(err, &exit) {
			return "", fmt.Errorf("cannot locate Git worktree: %s", strings.TrimSpace(string(exit.Stderr)))
		}
		return "", fmt.Errorf("cannot run Git: %w", err)
	}
	return strings.TrimSuffix(string(out), "\n"), nil
}
