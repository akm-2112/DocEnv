// Package repository locates the Git worktree containing the caller.
package repository

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
)

// Root lets Git resolve nested repositories, submodules and linked worktrees.
func Root(dir string) (string, error) {
	cmd := Git(context.Background(), dir, "rev-parse", "--show-toplevel")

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

// Git runs inside dir even when invoked from another repository's hook.
func Git(ctx context.Context, dir string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, "git", args...)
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
	return cmd
}
