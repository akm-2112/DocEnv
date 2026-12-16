package command

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/akm-2112/DocEnv/apps/cli/internal/auth"
	"github.com/akm-2112/DocEnv/apps/cli/internal/config"
	"github.com/akm-2112/DocEnv/apps/cli/internal/output"
	"github.com/akm-2112/DocEnv/apps/cli/internal/repository"
	"github.com/spf13/cobra"
	"golang.org/x/term"
)

func serverFor(raw string) (auth.Server, error) {
	if raw != "" {
		return auth.ParseServer(raw)
	}
	root, err := repository.Root(".")
	if err != nil {
		return auth.Server{}, errors.New("provide --server with the DocEnv web URL outside a configured repository")
	}
	c, err := config.Load(root)
	if err != nil {
		return auth.Server{}, err
	}
	if c == nil {
		return auth.Server{}, errors.New("no repository settings. Provide --server with the DocEnv web URL")
	}
	return auth.ParseServer(c.Server)
}

func readToken(cmd *cobra.Command, server auth.Server, stdin, asJSON bool) (string, error) {
	input := cmd.InOrStdin()
	file, isFile := input.(*os.File)
	interactive := isFile && term.IsTerminal(int(file.Fd()))
	if stdin {
		if interactive {
			return "", errors.New("use --token-stdin only with a pipe or redirected file")
		}
		line, err := bufio.NewReader(io.LimitReader(input, 128)).ReadString('\n')
		if err != nil && err != io.EOF {
			return "", errors.New("could not read token")
		}
		return strings.TrimSpace(line), nil
	}
	if asJSON || !interactive {
		return "", errors.New("use --token-stdin with a personal token on standard input")
	}
	fmt.Fprintf(cmd.ErrOrStderr(), "Signing in to %s\nPersonal access token (hidden): ", server)
	secret, err := term.ReadPassword(int(file.Fd()))
	fmt.Fprintln(cmd.ErrOrStderr())
	if err != nil {
		return "", errors.New("could not read hidden token")
	}
	return strings.TrimSpace(string(secret)), nil
}

func authCommand(action, description string) *cobra.Command {
	var raw, keyPath string
	var asJSON, stdin, ssh bool
	cmd := &cobra.Command{
		Use: action, Short: description,
		Args: func(_ *cobra.Command, args []string) error {
			if len(args) > 0 {
				return errors.New("unexpected argument. Never pass tokens as command arguments")
			}
			return nil
		},
		RunE: func(cmd *cobra.Command, args []string) error {
			if cmd.Flags().Changed("identity") && !ssh {
				return errors.New("--identity requires --ssh")
			}
			if action == "login" && stdin && raw == "" {
				return errors.New("--token-stdin requires an explicit --server destination")
			}
			server, err := serverFor(raw)
			if err != nil {
				return err
			}
			out := cmd.OutOrStdout()
			if action == "logout" {
				if err := server.Forget(); err != nil {
					return err
				}
				return output.SignedOut(out, server.String(), asJSON)
			}
			var token string
			if ssh {
				token, err = server.SSHLogin(cmd.Context(), keyPath, asJSON)
			} else if action == "login" {
				token, err = readToken(cmd, server, stdin, asJSON)
			} else {
				token, err = server.Token()
			}
			if err != nil {
				return err
			}
			identity, err := server.Verify(cmd.Context(), token)
			if err != nil {
				return err
			}
			if action == "login" {
				if err := server.Save(token); err != nil {
					return err
				}
			}
			return output.SignedIn(out, server.String(), identity, asJSON)
		},
	}
	cmd.Flags().StringVar(&raw, "server", "", "DocEnv web URL (defaults to the repository setting)")
	cmd.Flags().BoolVar(&asJSON, "json", false, "Print JSON without prompting")
	if action == "login" {
		cmd.Flags().BoolVar(&ssh, "ssh", false, "Sign in with a registered Ed25519 key")
		cmd.Flags().StringVarP(&keyPath, "identity", "i", "", "SSH key path (default ~/.ssh/id_ed25519), or .pub for ssh-agent")
		cmd.Flags().BoolVar(&stdin, "token-stdin", false, "Read a token from a pipe with an explicit --server")
		cmd.MarkFlagsMutuallyExclusive("ssh", "token-stdin")
	}
	return cmd
}
