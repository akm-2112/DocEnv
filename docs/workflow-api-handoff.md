# Walkthrough: API documentation handoff

Date: 2026-11-21.

Status: discussion walkthrough based on confirmed decisions. Open details are labeled below. This is not a first-release scope or a new implementation commitment.

Update on 2026-11-22: the user proposed a local-first alternative for step 2: the AI writes Markdown in a repository directory, then syncs completed content to the system. Completed-content visibility is preferred. Sync mechanics and whether this replaces or supplements direct writing are open; the direct-write walkthrough below remains the earlier route, not the only possible workflow.

Subsequent agreement on 2026-11-22: for the local-first route, the documentation task includes sending the completed content to the linked project without a second upload instruction. A request to draft locally only skips sending. Sending does not publish content company-wide or mark it reviewed. The earlier direct-write route remains an alternative under discussion; transport and failure handling are open.

Failure-handling agreement: if sending fails, keep the local document, clearly report “saved locally, not synced,” and allow retry. The agent reports sync success only after system confirmation. Retry policy and handling uncertain results remain open.

## Scenario and people

A backend developer asks an AI agent to implement an API and document it for a frontend developer. The frontend developer reads the documentation, studies it, and discusses questions. Later, the API changes and the documentation must be updated.

The API and document titles below are illustrative, not prescribed templates. This engineering scenario is one example within a company-wide product.

## 1. Establish the documentation destination

The company has a workspace with a project called “Customer application.” A new project starts with a blank canvas and a Create document button. The backend developer links their working code project to this documentation project once. The agent can reuse that destination, with an explicit override when another destination is intended.

Agreed: this is a documentation-context link, not Git synchronization. The documentation need not live in the code repository.

Open: project creation details, permissions, agent authentication, and where the destination configuration lives.

## 2. Ask the agent to create documentation

After the API is implemented, the backend developer asks:

> Document the new customer API for the frontend team, including the request, response, errors, and examples.

The agent writes documentation directly into the selected project in the system. It can supply Markdown, which the system presents as a formatted native document. There is no required intermediate step of writing `docs/api.md`, copying it to Google Docs, or manually sending an attachment.

Agreed: direct AI writing, Markdown-compatible content, and optional review. AI completion does not mean the document has been reviewed. History attributes the changes to the AI; precise attribution details are open.

Follow-up confirmed: an AI-created document's card is placed automatically in an available area of the canvas and can be rearranged by people afterward. The agent does not need layout instructions.

Current preference: show AI content after the completed content is saved/sent, rather than showing partial generation. Open: the integration protocol (MCP is a candidate), local-first sync alternative, creation response, exact placement algorithm, and transaction boundaries for updates.

## 3. Frontend developer finds and reads the document

An authorized frontend developer enters the project and opens “Customer API” from a card with a small content preview, or finds it through workspace search narrowed to the project. Opening it brings the continuous document into focus within the project experience.

The document can be read before review. If reviewed, the indicator refers to the reviewed version; subsequent changes are distinguishable as unreviewed. Read access and review status are separate.

Agreed: project canvas, small card previews, scoped search, continuous documents, optional review, and access permissions.

Open: notifications, direct document-link sharing behavior, and the exact search coverage. A notification or automatic message to the frontend developer has not been committed.

## 4. Frontend developer studies and discusses it

The frontend developer enters Study mode. Their one personal study space for this document keeps the source version they started with. They highlight a response field, write a question, draw an example UI flow, and arrange relevant material without changing the original document.

They can leave and reopen that same study space. To discuss the question, they share it with the backend developer. The recipient can view and comment but cannot edit, draw on, or rearrange the owner's study content under the current agreed scope.

Agreed: private-by-default study work, one saved space per user/document, a stable source version, explicit sharing, and initial view/comment access for recipients.

Follow-up confirmed: normal documents also support team comments outside Study mode, separately from shared-study comments. Private study notes, shared study comments, and normal-document comments are different contexts. Comment threads, permissions, sharing controls, and source-access rules remain open.

## 5. Correct or improve the original

If discussion reveals that the original document needs a correction, an authorized editor can change the normal document, with immediate shared updates. Study work can also be explicitly applied to the original later, but that workflow is intentionally deferred.

Agreed: normal source editing and study work are separate. Sharing a study does not itself apply its content to the original. Document changes have history and optional review.

Open: what “apply study work” includes, who can do it, whether review is needed, and how drawings or rearrangements become structured source changes. Not every annotation has an obvious source-document equivalent.

## 6. Update documentation after an API change

Later, the backend developer changes the API response and asks the agent to update the documentation. The agent identifies the existing “Customer API” document and changes relevant sections. It preserves document identity, links, history, and unrelated content such as a teammate's integration notes. If it cannot confidently identify the target, it asks the user.

For the proposed local-first route, confirmed on 2026-11-22: the agent fetches the latest portal version before updating its local document and checks the version again when sending. If it changed, the agent reconciles newer edits before saving; if changes conflict, it asks the user rather than overwriting them. Implementation details remain open.

The normal document reflects the update. An existing study space keeps its older source version until its owner chooses to bring in updates. The updated content is not automatically treated as reviewed.

Agreed: update existing documents rather than duplicate them, preserve unrelated content, keep document history, and retain study versions until explicit refresh.

Open: concurrent AI/human editing, section targeting, indicating that a study source is outdated, and reconciling study notes when the user brings in source updates. Automatic documentation updates on every code change have not been selected.

## Gaps surfaced by this walkthrough

1. Discussion location resolved: normal documents support comments separately from shared-study comments. Detailed commenting behavior remains open.
2. AI creation placement resolved in principle: cards appear automatically in an available canvas area and can be rearranged. Completed-content visibility is preferred; exact placement, sync triggers, and update transaction boundaries remain open.
3. Discovery and handoff: are search and canvas access sufficient initially, or are direct links/notifications needed?
4. Concurrent updates: what happens if an agent and a person edit the same section?
5. Study refresh and application: how do source updates and applying study work interact with version history and review?
6. Agent setup: how are project context, access, and document identity supplied reliably?

Discuss these individually. None is automatically assigned to the first release.
