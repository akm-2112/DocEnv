package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const namespace = "docenv-login-v1"

var nonceFormat = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
var publicKeyFormat = regexp.MustCompile(`^ssh-ed25519[ \t]+[A-Za-z0-9+/]{68}([ \t]+[^\r\n]*)?$`)

func (s Server) sshPost(ctx context.Context, path string, body map[string]string, result any) error {
	data, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.base+"/api/ssh/"+path, bytes.NewReader(data))
	if err != nil {
		return errors.New("invalid DocEnv server address")
	}
	req.Header.Set("Content-Type", "application/json")
	return request(req, 8192, result)
}

// SSHLogin reads only the public key. OpenSSH handles the private key or agent.
func (s Server) SSHLogin(ctx context.Context, path string, quiet bool) (string, error) {
	if path == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", errors.New("provide the SSH key path with --identity")
		}
		path = filepath.Join(home, ".ssh", "id_ed25519")
	}
	pub := path
	if !strings.HasSuffix(path, ".pub") {
		pub += ".pub"
	}
	data, err := os.ReadFile(pub)
	key := strings.TrimSpace(string(data))
	if err != nil || !publicKeyFormat.MatchString(key) {
		return "", errors.New("expected an Ed25519 .pub file beside the SSH identity")
	}
	key = "ssh-ed25519 " + strings.Fields(key)[1]
	var challenge struct{ Nonce string }
	if err := s.sshPost(ctx, "challenge", map[string]string{"publicKey": key}, &challenge); err != nil {
		return "", err
	}
	if !nonceFormat.MatchString(challenge.Nonce) {
		return "", errors.New("invalid DocEnv SSH challenge")
	}
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "ssh-keygen", "-q", "-Y", "sign", "-n", namespace, "-f", path)
	cmd.Stdin = strings.NewReader(strings.Join([]string{namespace, s.base, challenge.Nonce}, "\n"))
	if quiet {
		// Prevent passphrase prompts on the controlling terminal in JSON mode.
		cmd.Env = append(os.Environ(), "SSH_ASKPASS_REQUIRE=force", "SSH_ASKPASS=/usr/bin/false")
	}
	signature, err := cmd.Output()
	if err != nil {
		return "", errors.New("could not sign with ssh-keygen. Check OpenSSH and your identity or load the key in ssh-agent")
	}
	var session struct{ Secret string }
	if err := s.sshPost(ctx, "verify", map[string]string{"nonce": challenge.Nonce, "signature": string(signature)}, &session); err != nil {
		return "", err
	}
	if !tokenFormat.MatchString(session.Secret) {
		return "", errors.New("invalid DocEnv SSH session")
	}
	return session.Secret, nil
}
