// Package docsync compares a Git snapshot with published source metadata.
package docsync

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"strings"

	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
	"github.com/akm-2112/DocEnv/apps/cli/internal/repository"
)

func safe(name string) bool {
	return fs.ValidPath(name) && name != "." && !strings.ContainsAny(name, "\\:\x00") &&
		!strings.Contains("/"+strings.ToLower(name)+"/", "/.git/")
}

func selected(name string, cfg config.Sync) bool {
	return name == "README.md" && cfg.IncludeReadme ||
		strings.HasPrefix(name, cfg.Directory+"/") && strings.EqualFold(path.Ext(name), ".md")
}

// Only regular files qualify. Check each ancestor so a replaced directory
// cannot turn a tracked path into a link to another tree.
func regular(root *os.Root, name string) (bool, error) {
	for dir := path.Dir(name); dir != "."; dir = path.Dir(dir) {
		info, err := root.Lstat(dir)
		if errors.Is(err, fs.ErrNotExist) || err == nil && !info.IsDir() {
			return false, nil
		}
		if err != nil {
			return false, err
		}
	}
	info, err := root.Lstat(name)
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return info.Mode().IsRegular(), nil
}

func scan(ctx context.Context, root string, cfg config.Sync, working bool, previous []Source) (string, map[string]string, map[string]bool, error) {
	if !safe(cfg.Directory) {
		return "", nil, nil, errors.New("invalid sync directory")
	}
	tree, err := os.OpenRoot(root)
	if err != nil {
		return "", nil, nil, err
	}
	defer tree.Close()
	git := func(args ...string) *exec.Cmd {
		return repository.Git(ctx, root, append([]string{"--literal-pathspecs"}, args...)...)
	}
	commit := ""
	args := []string{"ls-files", "--cached", "--others", "--deduplicate", "-z", "--"}
	if !working {
		head, err := git("rev-parse", "--verify", "HEAD^{commit}").Output()
		if err != nil {
			return "", nil, nil, errors.New("cannot resolve HEAD. Commit first or use --working-tree")
		}
		commit = strings.TrimSpace(string(head))
		args = []string{"ls-tree", "-r", "-z", commit, "--"}
	}
	args = append(args, cfg.Directory, ".docenvignore")
	if cfg.IncludeReadme {
		args = append(args, "README.md")
	}
	for d := path.Dir(cfg.Directory); ; d = path.Dir(d) {
		args = append(args, path.Join(d, ".gitignore"))
		if d == "." {
			break
		}
	}
	raw, err := git(args...).Output()
	if err != nil {
		return "", nil, nil, fmt.Errorf("list repository files: %w", err)
	}
	blobs := map[string]string{}
	paths := map[string]bool{}
	for _, s := range previous {
		if selected(s.Path, cfg) {
			paths[s.Path] = true
		}
	}
	for entry := range strings.SplitSeq(string(raw), "\x00") {
		if entry == "" {
			continue
		}
		name, oid := entry, ""
		if !working {
			meta, file, _ := strings.Cut(entry, "\t")
			parts := strings.Fields(meta)
			if len(parts) != 3 || (parts[0] != "100644" && parts[0] != "100755") {
				continue
			}
			name, oid = file, parts[2]
		}
		if !selected(name, cfg) && path.Base(name) != ".gitignore" && name != ".docenvignore" {
			continue
		}
		if !safe(name) {
			return "", nil, nil, fmt.Errorf("unsafe repository path %q", name)
		}
		if working {
			ok, err := regular(tree, name)
			if err != nil {
				return "", nil, nil, err
			}
			if !ok {
				continue
			}
		}
		blobs[name] = oid
		if selected(name, cfg) {
			paths[name] = true
		}
	}
	copyFile := func(name string, w io.Writer) error {
		if working {
			file, err := tree.Open(name)
			if err != nil {
				return err
			}
			defer file.Close()
			_, err = io.Copy(w, file)
			return err
		}
		cmd := git("cat-file", "blob", blobs[name])
		cmd.Stdout = w
		return cmd.Run()
	}
	rules := map[string][]byte{}
	for name := range blobs {
		if path.Base(name) == ".gitignore" || name == ".docenvignore" {
			var buf bytes.Buffer
			if err := copyFile(name, &buf); err != nil {
				return "", nil, nil, err
			}
			rules[name] = buf.Bytes()
		}
	}
	ignored, err := exclusions(ctx, paths, rules)
	if err != nil {
		return "", nil, nil, err
	}
	hashes := map[string]string{}
	for name := range paths {
		if _, ok := blobs[name]; !ok || ignored[name] {
			continue
		}
		hash := sha256.New()
		if err := copyFile(name, hash); err != nil {
			return "", nil, nil, fmt.Errorf("hash %q: %w", name, err)
		}
		hashes[name] = fmt.Sprintf("%x", hash.Sum(nil))
	}
	return commit, hashes, ignored, nil
}

// Git supplies pattern matching, including nested rules and negation. Use
// isolated trees so neither ignore file can override the other's exclusions.
func exclusions(ctx context.Context, paths map[string]bool, rules map[string][]byte) (map[string]bool, error) {
	ignored := map[string]bool{}
	var input bytes.Buffer
	for name := range paths {
		input.WriteString(name)
		input.WriteByte(0)
	}
	check := func(files map[string][]byte) error {
		if len(files) == 0 || len(paths) == 0 {
			return nil
		}
		dir, err := os.MkdirTemp("", "docenv-ignore-")
		if err != nil {
			return err
		}
		defer os.RemoveAll(dir)
		if err := repository.Git(ctx, dir, "init", "-q", "--template=").Run(); err != nil {
			return err
		}
		for name, data := range files {
			target := filepath.Join(dir, name)
			if err := os.MkdirAll(filepath.Dir(target), 0700); err != nil {
				return err
			}
			if err := os.WriteFile(target, data, 0600); err != nil {
				return err
			}
		}
		cmd := repository.Git(ctx, dir, "-c", "core.excludesFile="+os.DevNull, "check-ignore", "--no-index", "--stdin", "-z")
		cmd.Stdin = bytes.NewReader(input.Bytes())
		out, err := cmd.Output()
		var exit *exec.ExitError
		if err != nil && !(errors.As(err, &exit) && exit.ExitCode() == 1) {
			return fmt.Errorf("check ignore files: %w", err)
		}
		for name := range strings.SplitSeq(string(out), "\x00") {
			if name != "" {
				ignored[name] = true
			}
		}
		return nil
	}
	if data, ok := rules[".docenvignore"]; ok {
		delete(rules, ".docenvignore")
		if err := check(map[string][]byte{".gitignore": data}); err != nil {
			return nil, err
		}
	}
	return ignored, check(rules)
}
