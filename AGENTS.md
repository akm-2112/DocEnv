# DocEnv repository instructions

DocEnv is a self-hosted documentation workspace for any department. The first release focuses on a project canvas and collaborative document editing for people. The local prototype demonstrates that workflow with demo identities.

- Start with [the product vision](docs/product-vision.md) and [decision log](docs/decisions.md). Use [open questions](docs/open-questions.md) to find unresolved product choices and [the technical proposal](docs/version-1-technical-proposal.md) for candidate integrations.
- Keep frontend, backend, and project docs in this repository. Use `apps/web/` and `apps/api/` as the production apps are introduced. `prototype/` is a runnable reference for canvas and editor collaboration.
- Use React, Vite, Tiptap, and Yjs for the web app and TypeScript, Node.js, Fastify, and PostgreSQL for the backend. Check the decision log before adopting candidate libraries.
- For product changes that affect scope or collaboration behavior, use the [DocEnv development skill](.agents/skills/docenv-development/SKILL.md). Follow the user's requested pairing style when they want hands-on practice.
- Keep implementation in small increments for review. Use descriptive branch names such as `feature/create-project`.

Run the prototype with `npm ci --prefix prototype` and `npm run dev --prefix prototype`. Use `npm run build --prefix prototype` to check the prototype bundle.
