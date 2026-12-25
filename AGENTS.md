# DocEnv repository instructions

DocEnv is a self-hosted documentation workspace for any department. The maintainer decides product direction, visual design, release scope and publication. Read [feature status](FEATURE_STATUS.md) before describing what works today.

- Start with [the product vision](docs/product-vision.md) and [decision log](docs/decisions.md). Use [open questions](docs/open-questions.md) to find unresolved product choices and [the technical proposal](docs/version-1-technical-proposal.md) for candidate integrations.
- Keep frontend, backend, and project docs in this repository. The application lives in `apps/web/` and `apps/api/`. The Go CLI and local MCP server share `apps/cli/`. `prototype/` is a runnable reference for canvas and editor collaboration.
- Use React, Vite, Tiptap, and Yjs for the web app and TypeScript, Node.js, Fastify, and PostgreSQL for the backend. Check the decision log before adopting candidate libraries.
- For product changes that affect scope or collaboration behavior, use the [DocEnv development skill](.agents/skills/docenv-development/SKILL.md). Follow the user's requested pairing style when they want hands-on practice.
- Keep implementation in small increments for review. Use descriptive branch names such as `feature/create-project`.

## Collaboration and file ownership

These defaults apply unless the maintainer assigns work differently. [Claude instructions](CLAUDE.md) use this same ownership table.

| Lead | Files and responsibilities |
| --- | --- |
| Codex | `apps/web/`, `apps/api/`, `apps/cli/`, `prototype/`, their READMEs, tests, dependencies and migrations. Own application UX implementation, architecture, security, performance, deployment, CI and technical tooling. |
| Codex | Internal engineering guides in `docs/`, except the website plan and shared decision records below. Maintain `.agents/skills/docenv-development/` and technical entries in [feature status](FEATURE_STATUS.md). |
| Claude | `apps/site/` including site code and assets, `documentation/` for public guides, `docs/website-reading-plan.md`, root `README.md`, `ROADMAP.md`, `LAUNCH.md`, branding, tutorials, release copy and marketing drafts. |
| Shared | `docs/product-vision.md`, `docs/decisions.md`, `docs/open-questions.md`, the two agent instruction files and [feature status](FEATURE_STATUS.md). Record agreed decisions separately from proposals. Coordinate changes to licensing and third-party notices with the maintainer. |

Claude supplies brand assets and proposed application copy. Codex integrates them into the application unless the maintainer assigns that integration to Claude. Coordinate overlapping edits by naming the files and intended changes in the handoff. Preserve existing work, including uncommitted branding edits. Continue independent tasks while an overlap is unresolved.

## Working in parallel

1. Check `git status -sb` and relevant diffs before editing. For concurrent work use separate branches in separate worktrees. Respect an explicitly requested current branch. Never switch another contributor’s active checkout. Use descriptive branch names without agent names.
2. Keep changes small. Stage specific paths or hunks and inspect `git diff --cached` before each local commit. Keep technical and public-facing changes in separate commits. Never revert, stash, clean or commit another contributor’s work.
3. Verify the affected workflow. Update the relevant status row with evidence, limits and any public copy needing revision. Claude records copy changes in the handoff section. Reconcile concurrent changes before committing shared files.
4. Keep credentials, customer data and private workspace details out of examples and commits. Do not push, publish, deploy, create releases or post externally without explicit maintainer approval for that action.

## Prototype

Run the prototype with `npm ci --prefix prototype` and `npm run dev --prefix prototype`. Use `npm run build --prefix prototype` to check the prototype bundle.

<!-- docenv:start -->
## DocEnv

For documentation tasks, read .docenv/instructions.md and follow the relevant project template.
<!-- docenv:end -->
