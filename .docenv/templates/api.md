# METHOD /path

Say what this endpoint does, who calls it and what it changes.

## Access

Say how to sign the request and which permission is needed. Use placeholders for secrets.

## Request

| Field | Where | Type | Required | Rules and default |
| --- | --- | --- | --- | --- |
| name | body | string | Yes | 1 to 100 characters |

```http
METHOD /path
Content-Type: application/json

{ "name": "Sample" }
```

## Success

Give the status and an example. Explain fields that can be empty, and paging if there is any.

```json
{ "id": "sample-1", "name": "Sample" }
```

## Errors

| Status | Code | Why it happens | What the caller should do |
| --- | --- | --- | --- |
| 400 | invalid_name | The name is missing or too long | Fix the name and send it again |

Say whether it is safe to send the same request twice.
