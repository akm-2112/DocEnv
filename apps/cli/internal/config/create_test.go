package config

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

func TestCreateOnce(t *testing.T) {
	root := t.TempDir()
	c, err := New("https://docs.example.com", "booking")
	if err != nil {
		t.Fatal(err)
	}
	c.Sync = &Sync{Directory: "docs", Branch: "main"}
	preview, err := c.Preview()
	if err != nil {
		t.Fatal(err)
	}
	if err := c.Create(root); err != nil {
		t.Fatal(err)
	}
	other, err := New(c.Server, "other")
	if err != nil || other.RepositoryID == c.RepositoryID {
		t.Fatal("expected unique repository ID")
	}
	if err := other.Create(root); err == nil {
		t.Fatal("overwrote an existing config")
	}
	data, err := os.ReadFile(filepath.Join(root, Path))
	if err != nil || !bytes.Equal(data, preview) {
		t.Fatal("saved config differs from preview")
	}
	loaded, err := Load(root)
	if err != nil || loaded.RepositoryID != c.RepositoryID {
		t.Fatal("mapping did not round trip")
	}
	entries, err := os.ReadDir(filepath.Join(root, ".docenv"))
	if err != nil || len(entries) != 1 {
		t.Fatal("temporary files left behind")
	}
}

func TestCreateRejectsLinkedDirectory(t *testing.T) {
	root := t.TempDir()
	target := t.TempDir()
	if err := os.Symlink(target, filepath.Join(root, ".docenv")); err != nil {
		t.Skip(err)
	}
	c, err := New("https://docs.example.com", "booking")
	if err != nil {
		t.Fatal(err)
	}
	if err := c.Create(root); err == nil {
		t.Fatal("accepted symlink")
	}
	if _, err := os.Stat(filepath.Join(target, "config.json")); !os.IsNotExist(err) {
		t.Fatal("wrote outside worktree")
	}
}
