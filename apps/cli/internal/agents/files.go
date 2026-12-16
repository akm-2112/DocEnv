package agents

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// Reject symlinks anywhere along the managed path, including skill directories.
func read(root, path string) (string, os.FileInfo, error) {
	name := root
	parts := strings.Split(path, "/")
	for i, part := range parts {
		name = filepath.Join(name, part)
		info, err := os.Lstat(name)
		if os.IsNotExist(err) {
			return "", nil, nil
		}
		if err != nil {
			return "", nil, err
		}
		if i < len(parts)-1 {
			if !info.IsDir() {
				return "", nil, fmt.Errorf("expected a local directory at %s", name)
			}
			continue
		}
		if !info.Mode().IsRegular() || info.Size() > 1<<20 {
			return "", nil, fmt.Errorf("expected a local file up to 1 MiB at %s", path)
		}
		data, err := os.ReadFile(name)
		return string(data), info, err
	}
	return "", nil, fmt.Errorf("invalid path")
}

func (c Change) check(root string) error {
	data, info, err := read(root, c.Path)
	if err != nil {
		return err
	}
	if data != c.before || (info == nil) != (c.info == nil) || (info != nil && (!os.SameFile(info, c.info) || info.Mode() != c.info.Mode())) {
		return fmt.Errorf("%s changed during preview. Review setup again", c.Path)
	}
	return nil
}

func Apply(root string, changes []Change) error {
	for _, c := range changes {
		if err := c.check(root); err != nil {
			return err
		}
	}
	for _, c := range changes {
		if c.Action != "unchanged" {
			if err := c.write(root); err != nil {
				return err
			}
		}
	}
	return nil
}

func (c Change) write(root string) error {
	name := filepath.Join(root, c.Path)
	dir := filepath.Dir(name)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	if err := c.check(root); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".docenv-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.WriteString(c.after)
	if err == nil && c.info != nil {
		err = f.Chmod(c.info.Mode().Perm())
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if c.info == nil {
		return os.Link(f.Name(), name)
	}
	if err := c.check(root); err != nil {
		return err
	}
	return os.Rename(f.Name(), name)
}
