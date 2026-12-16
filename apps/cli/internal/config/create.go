package config

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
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
	tmp, err := os.CreateTemp(dir, ".init-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, writeErr := tmp.Write(data)
	closeErr := tmp.Close()
	if writeErr != nil {
		return writeErr
	}
	if closeErr != nil {
		return closeErr
	}
	if err := os.Link(tmp.Name(), filepath.Join(root, Path)); err != nil {
		if errors.Is(err, os.ErrExist) {
			return errors.New("configuration already exists. Run docenv status to inspect it")
		}
		return err
	}
	return nil
}
