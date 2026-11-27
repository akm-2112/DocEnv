# DocEnv API

`src/app.ts` sets up Fastify and registers routes. `src/server.ts` starts the HTTP listener. Keeping those separate lets us exercise the routes without opening a port.

Create a dedicated `docenv` database in a local PostgreSQL instance. DBngin works for local development. With Node.js 22 and PostgreSQL's `psql` client available, run these commands from the repository root. Replace the example connection URL with your database login and port.

```sh
export DATABASE_URL='postgresql://postgres@127.0.0.1:5432/docenv'
export AUTH_SECRET="$(openssl rand -hex 32)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/001_create_projects.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/002_create_workspaces.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/003_create_auth_and_memberships.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/004_create_project_invites.sql
npm ci --prefix apps/api
npm run build --prefix apps/api
npm start --prefix apps/api
```

Open `http://127.0.0.1:3000/health`. The route returns HTTP 200 with `{"status":"ok"}` when the API is running.

For an existing development database, apply the migrations it is missing. Migration 003 creates Better Auth's PostgreSQL tables and DocEnv workspace memberships. Apply it once.

When the database has no workspace, the server prints a setup link in its console. Treat it as a credential. Open it to name the workspace and enter the first admin's name, email, and password. The password must be between 12 and 128 characters. A successful submission creates the workspace, account, and admin membership together and closes setup. Restarting the API issues a replacement link while the database is empty.

Open the [web app](../web/README.md) and sign in with the admin account. Keep the same `AUTH_SECRET` across restarts to preserve existing sessions. The app origin defaults to `http://127.0.0.1:5173`. Set `APP_ORIGIN` if you run the browser app on a different origin.

- `POST /projects` accepts `{"name":"Customer application"}` with an admin session. It saves the project in that admin's workspace and returns HTTP 201 with the ID and trimmed name. A missing, blank, or non-string name returns HTTP 400.
- `GET /projects` returns the current admin's workspace projects, ordered by name and then ID. Records from the earlier loopback API without a workspace are excluded.
- Both routes require a current Workspace admin session. Teammate roles will be added with project access grants.
- `POST /projects/:projectId/invites` accepts `{"role":"view"}` or `{"role":"edit"}` for a project in the admin's workspace. It returns HTTP 201 with the invite ID, role, expiry, and link. The link expires after seven days. The database stores its token digest. Invite acceptance and copy controls follow in later increments.
