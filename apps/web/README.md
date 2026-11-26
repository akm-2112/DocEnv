# DocEnv web app

Start the [local API](../api/README.md), then run from the repository root:

```sh
npm ci --prefix apps/web
npm run dev --prefix apps/web
```

Open `http://127.0.0.1:5173` and sign in with the first admin account. During development, Vite forwards auth and project requests under `/api/` to the Fastify API on port 3000.

Run `npm run build --prefix apps/web` to check TypeScript and build the browser app.
