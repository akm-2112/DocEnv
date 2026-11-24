---
name: docenv-development
description: Plan, implement, or review DocEnv features involving the project canvas, collaborative document editor, onboarding, access control, or release scope. Use within the DocEnv repository.
---

# DocEnv development

Locate the repository root that contains `AGENTS.md`. Use [the decision log](../../../docs/decisions.md) for confirmed requirements and [the product vision](../../../docs/product-vision.md) for the Version 1 workflow. Consult [open questions](../../../docs/open-questions.md) and [the technical proposal](../../../docs/version-1-technical-proposal.md) when the task touches an unsettled choice. Keep confirmed decisions and proposals clearly identified when updating the docs.

- Keep Version 1 centered on invite-only project access, the shared canvas, and the visual editor. Treat Study mode, AI sending, company-wide publication, and other deferred capabilities as later work.
- Share card positions, connections, and document edits. Keep pan and zoom local to each person. Opening a card should retain canvas context and returning should restore the previous view.
- Enforce project access on the server for HTTP requests and live sync. For changes to authorization, verify Viewer and Editor behavior through both paths.
- For changes to live collaboration or persistence, exercise two isolated browser sessions and check that document content and shared layout survive reloading. Restart the server when changing storage. For editor format changes, check representative Markdown through import, visual editing, and export.

Use [the prototype instructions](../../../prototype/README.md) when reproducing canvas or editor behavior. Treat the prototype's single project and demo identities as test fixtures.
