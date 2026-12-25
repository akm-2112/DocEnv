# Run the tests

[The workflow](../.github/workflows/test.yml) runs these checks on pull requests and on pushes to `main`. Each package needs `npm ci` and `npm run build` first.

| Check | Run from | Command |
| --- | --- | --- |
| API | `apps/api` | `TEST_DATABASE_URL=postgresql://… ../../scripts/test-node.sh` |
| Web | `apps/web` | `../../scripts/test-node.sh` |
| CLI | `apps/cli` | `go vet ./... && go test ./...` |
| Website | `apps/site` | `npm run build` |
| Browser | `tests/browser` | `npm ci && npm test` |

The API tests need Node.js 22, `ssh-keygen` and a PostgreSQL database for testing only. They create and drop their own schemas. The script fails when a test is skipped, so a missing database cannot pass unnoticed.

The browser test needs Chrome and a new, empty Compose install from the same checkout. It creates the first admin, so never point it at a workspace you use.
