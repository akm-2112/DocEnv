package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
)

const MaxUpdateBytes = 1 << 20

var liveVersion = regexp.MustCompile(`^[0-9]{1,19}$`)
var ErrConflict = errors.New("document changed. Read the section again, reconcile edits and submit the reviewed version")

type UpdateResult struct {
	Changed     bool   `json:"changed"`
	LiveVersion string `json:"liveVersion"`
	RevisionID  string `json:"revisionId,omitempty"`
}

// UpdateSection never fetches a newer version on behalf of the caller.
// Only the person or agent that reviewed the body can reconcile a conflict.
func (d Documents) UpdateSection(ctx context.Context, id, section, version string, body []json.RawMessage) (UpdateResult, error) {
	var result UpdateResult
	if !identifier.MatchString(id) || !identifier.MatchString(section) {
		return result, errors.New("invalid document or section ID")
	}
	if !liveVersion.MatchString(version) {
		return result, errors.New("supply the decimal liveVersion from the section read")
	}
	if body == nil {
		return result, errors.New("missing section body")
	}
	payload, err := json.Marshal(struct {
		Version string            `json:"expectedLiveVersion"`
		Body    []json.RawMessage `json:"body"`
	}{version, body})
	if err != nil || len(payload) > MaxUpdateBytes {
		return result, errors.New("invalid section body or request exceeds 1 MiB")
	}
	if embeddedToken.Match(payload) || bytes.Contains(payload, []byte("[REDACTED DOCENV TOKEN]")) {
		return result, errors.New("remove DocEnv credentials or masked token placeholders before saving")
	}
	url := d.server.base + "/api/" + d.path + "/documents/" + id + "/sections/" + section
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, url, bytes.NewReader(payload))
	if err != nil {
		return result, errors.New("invalid DocEnv server address")
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+d.token)
	// A missing changed flag must never be reported as a confirmed no-op.
	var reply struct {
		Changed     *bool  `json:"changed"`
		LiveVersion string `json:"liveVersion"`
		RevisionID  string `json:"revisionId"`
	}
	if err := request(req, 16384, &reply); err != nil {
		return result, err
	}
	if reply.Changed == nil || !liveVersion.MatchString(reply.LiveVersion) ||
		(*reply.Changed && (!identifier.MatchString(reply.RevisionID) || reply.LiveVersion == version)) ||
		(!*reply.Changed && (reply.LiveVersion != version || reply.RevisionID != "")) {
		return result, errors.New("could not confirm update. Read the section before retrying")
	}
	return UpdateResult{*reply.Changed, reply.LiveVersion, reply.RevisionID}, nil
}
