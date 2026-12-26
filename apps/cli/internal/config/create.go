package config

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
)

// New assigns an opaque repository ID once. Sharing the resulting file via
// Git preserves identity across clones and directory renames.
func New(server, projectID string) (Config, error) {
	var id [16]byte
	if _, err := rand.Read(id[:]); err != nil {
		return Config{}, err
	}
	id[6] = id[6]&0x0f | 0x40
	id[8] = id[8]&0x3f | 0x80
	return Config{Version: 1, Server: server, ProjectID: projectID,
		RepositoryID: fmt.Sprintf("%x-%x-%x-%x-%x", id[:4], id[4:6], id[6:8], id[8:10], id[10:])}, nil
}

func (c Config) Preview() ([]byte, error) {
	if err := c.validate(); err != nil {
		return nil, err
	}
	data, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return nil, err
	}
	return append(data, '\n'), nil
}

// Create publishes the complete file only if no other process created it
// while the user reviewed the preview. Rename could overwrite that file.
func (c Config) Create(root string) error {
	data, err := c.Preview()
	if err != nil {
		return err
	}
	dir := filepath.Join(root, ".docenv")
	if err := os.Mkdir(dir, 0755); err != nil && !errors.Is(err, os.ErrExist) {
		return err
	}
	info, err := os.Lstat(dir)
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return errors.New("expected a local .docenv directory")
	}
	tmp, err := stage(dir, data)
	if err != nil {
		return err
	}
	defer os.Remove(tmp)
	if err := os.Link(tmp, filepath.Join(root, Path)); err != nil {
		if errors.Is(err, os.ErrExist) {
			return errors.New("configuration already exists. Run docenv status to inspect it")
		}
		return err
	}
	return nil
}

// Replace updates the file only if it still holds the reviewed settings.
func (c Config) Replace(root string, reviewed Config) error {
	data, err := c.Preview()
	if err != nil {
		return err
	}
	file := filepath.Join(root, Path)
	info, err := os.Lstat(file)
	if err != nil {
		return err
	}
	tmp, err := stage(filepath.Dir(file), data)
	if err != nil {
		return err
	}
	defer os.Remove(tmp)
	if err := os.Chmod(tmp, info.Mode().Perm()); err != nil {
		return err
	}
	current, err := Load(root)
	if err != nil {
		return err
	}
	if current == nil || !reflect.DeepEqual(*current, reviewed) {
		return errors.New("configuration changed during review. Run docenv init again")
	}
	return os.Rename(tmp, file)
}

// stage writes the complete file beside its destination.
func stage(dir string, data []byte) (string, error) {
	tmp, err := os.CreateTemp(dir, ".init-*")
	if err != nil {
		return "", err
	}
	_, writeErr := tmp.Write(data)
	if err := errors.Join(writeErr, tmp.Close()); err != nil {
		os.Remove(tmp.Name())
		return "", err
	}
	return tmp.Name(), nil
}
