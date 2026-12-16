package auth

import (
	"context"
	"errors"

	"github.com/akm-2112/DocEnv/apps/cli/internal/docsync"
)

func (d Documents) Sources(ctx context.Context, repositoryID string) ([]docsync.Source, error) {
	if !identifier.MatchString(repositoryID) {
		return nil, errors.New("invalid repository ID")
	}
	var result struct{ Sources []docsync.Source }
	if err := d.server.get(ctx, d.token, d.path+"/repositories/"+repositoryID+"/sources", 16<<20, &result); err != nil {
		return nil, err
	}
	if result.Sources == nil {
		return nil, errors.New("missing repository source metadata")
	}
	return result.Sources, nil
}
