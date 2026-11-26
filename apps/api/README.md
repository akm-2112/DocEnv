# DocEnv API

`src/app.ts` sets up Fastify and registers routes. `src/server.ts` starts the HTTP listener. Keeping those separate lets us exercise the routes without opening a port.

Create a dedicated `docenv` database in a local PostgreSQL instance. DBngin works for local development. With Node.js 22 and PostgreSQL's `psql` client available, run these commands from the repository root. Replace the example connection URL with your database login and port.

```sh
export DATABASE_URL='postgresql://postgres@127.0.0.1:5432/docenv'
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/001_create_projects.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/002_create_workspaces.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/003_create_auth_and_memberships.sql
npm ci --prefix apps/api
npm run build --prefix apps/api
npm start --prefix apps/api
```

Open `http://127.0.0.1:3000/health`. The route returns HTTP 200 with `{"status":"ok"}` when the API is running.

For an existing development database, apply the migrations it is missing. Migration 003 creates Better Auth's PostgreSQL tables and DocEnv workspace memberships. Apply it once.

When the database has no workspace, the server prints a setup link in its console. Treat it as a credential. Open it to name the workspace and enter the first admin's name, email, and password. The password must be between 12 and 128 characters. A successful submission creates the workspace, account, and admin membership together and closes setup. Restarting the API issues a replacement link while the database is empty. The browser sign-in screen comes in a later increment.

Send a JSON project name to exercise the create route:

```sh
curl -i http://127.0.0.1:3000/projects \
  -H 'Content-Type: application/json' \
  -d '{"name":"Customer application"}'
```

A valid request saves the project to PostgreSQL, then returns HTTP 201 with its ID and trimmed name. A missing, blank, or non-string name returns HTTP 400.

List saved projects with:

```sh
curl http://127.0.0.1:3000/projects
```

The response has a `projects` array sorted by name, with ID as the tie-breaker. An empty database returns `{"projects":[]}`.

The API listens on loopback for local development. The workspace migration allows projects to reference a workspace. Existing rows and projects created by the current local API remain unassigned until workspace setup and ownership are wired into the API.
