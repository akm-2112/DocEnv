# DocEnv web app

Start the [local API](../api/README.md), then run from the repository root:

```sh
npm ci --prefix apps/web
npm run dev --prefix apps/web
```

Open the local URL printed by Vite. During development, Vite forwards `/api/projects` to the Fastify API on port 3000.

Run `npm run build --prefix apps/web` to check TypeScript and build the browser app.
