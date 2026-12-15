package auth

import (
	"crypto/sha256"
	"errors"
	"fmt"

	"github.com/zalando/go-keyring"
)

const service = "DocEnv CLI"

var ErrSignedOut = errors.New("no saved login for this server. Run docenv login")
var errKeyring = errors.New("cannot access the operating system credential store. Check that it is available and unlocked")

// Hash the full normalized URL for a fixed-length, platform-independent key.
func (s Server) account() string { return fmt.Sprintf("%x", sha256.Sum256([]byte(s.base))) }

func (s Server) Save(token string) error {
	if err := keyring.Set(service, s.account(), token); err != nil {
		return errKeyring
	}
	return nil
}

func (s Server) Token() (string, error) {
	token, err := keyring.Get(service, s.account())
	if errors.Is(err, keyring.ErrNotFound) {
		return "", ErrSignedOut
	}
	if err != nil {
		return "", errKeyring
	}
	return token, nil
}

func (s Server) Forget() error {
	err := keyring.Delete(service, s.account())
	if err != nil && !errors.Is(err, keyring.ErrNotFound) {
		return errKeyring
	}
	return nil
}
