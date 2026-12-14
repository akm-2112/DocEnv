package main

import (
	"fmt"
	"os"

	"github.com/akm-2112/DocEnv/apps/cli/internal/command"
)

// Release builds can set this with -ldflags "-X main.version=...".
var version = "dev"

func main() {
	root := command.NewRoot(version)
	if err := root.Execute(); err != nil {
		fmt.Fprintln(os.Stderr, "docenv:", err)
		os.Exit(1)
	}
}
