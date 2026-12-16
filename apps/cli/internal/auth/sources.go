package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"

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

func (d Documents) Publish(ctx context.Context, repositoryID string, p docsync.Publication) (docsync.Receipt, error) {
	var receipt docsync.Receipt
	if !identifier.MatchString(repositoryID) {
		return receipt, errors.New("invalid repository ID")
	}
	data, err := json.Marshal(p)
	if err != nil {
		return receipt, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, d.server.base+"/api/"+d.path+"/repositories/"+repositoryID+"/sources", bytes.NewReader(data))
	if err != nil {
		return receipt, err
	}
	req.Header.Set("Authorization", "Bearer "+d.token)
	req.Header.Set("Content-Type", "application/json")
	if err := request(req, 16384, &receipt); err != nil {
		return receipt, err
	}
	if !identifier.MatchString(receipt.DocumentID) || receipt.RevisionID != "" && !identifier.MatchString(receipt.RevisionID) {
		return receipt, errors.New("invalid sync response")
	}
	return receipt, nil
}
