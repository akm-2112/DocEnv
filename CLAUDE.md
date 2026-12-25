# Claude’s DocEnv instructions

Start with [AGENTS.md](AGENTS.md) for the shared ownership table and Git rules, then read [feature status](FEATURE_STATUS.md) for implemented behavior, evidence and outstanding handoffs. The maintainer makes final product, design and release decisions.

## Public experience

- Lead the landing site in `apps/site/`, public guides in `documentation/`, the website plan, root README, roadmap, launch materials, brand assets and marketing drafts.
- Codex leads the web application, API, CLI, MCP, infrastructure, tests and internal engineering documentation. For changes inside those areas, hand off the target files, desired outcome and relevant assets. Follow explicit maintainer assignments for cross-cutting work.
- Use the [vision](docs/product-vision.md) and [decision log](docs/decisions.md) for intent. Verify commands, permissions and feature claims against the linked implementation or app README. When sources disagree, flag the claim in the shared handoff and leave it out of published copy until resolved.
- Keep local capabilities, demos and proposed features clearly distinguished. Use fictional examples and sanitized screenshots. Avoid release dates, availability, license or production-readiness claims without supporting evidence and maintainer approval.

## Before handing back

1. Check status and diffs. Use a separate worktree and descriptive branch for parallel work unless the maintainer specifies the current branch. Never switch the other contributor’s checkout or overwrite their edits.
2. For site changes follow the local site instructions in `apps/site/README.md`. Check affected links, examples, layouts and mobile behavior. Record what you verified and what remains untested.
3. Update the public-facing handoff in [feature status](FEATURE_STATUS.md). Let Codex confirm changes to technical status. Stage only your own paths or hunks, inspect the staged diff and keep local commits separate.
4. Obtain explicit maintainer approval before pushing, deploying, publishing a release or posting to social media. Preparing a draft grants no publication permission.

<!-- docenv:start -->
## DocEnv

For documentation tasks, read .docenv/instructions.md and follow the relevant project template.
<!-- docenv:end -->
