# Open questions

Last updated: 2026-11-23.

This is a discussion backlog, not a request to answer everything at once. Work through one topic at a time.

See the [API documentation walkthrough](workflow-api-handoff.md) for a complete example, with confirmed behavior distinguished from open details. The walkthrough is not a release scope.

## Current topic: structured documents on a canvas

Confirmed: normal documents use a continuous page with writing, editing, drawing, and immediate shared updates. A separate study mode supports notes, drawing, writing, comments, and whiteboard work privately by default without automatically changing the original. Study work can be shared with selected workspace members or company-wide. The final mode name is open.

Project navigation, the normal document, and study work are distinct concepts. This does not yet prescribe separate screens or controls. The user wants help exploring concrete experiences rather than being asked to select an abstract technical model.

Confirmed: each user has one saved personal study space per document. Reopening Study mode returns to it; multiple studies for the same user/document are not part of the agreed model.

Confirmed: study work retains the source version the user started with. The original can change independently; bringing those updates into the study space is the user's choice.

Confirmed: shared study recipients can view and comment for now. Collaborative study editing is deferred for possible future expansion.

Questions to explore next:

1. Study mode retains a stable source version. How is that version represented and displayed on the canvas? Other document objects on the project canvas may have different behavior, which remains open.
2. Does “break down” in reading mean showing excerpts independently? Creating actual child documents would be a separate source-editing operation if supported.
3. How does a user explicitly enter source editing and distinguish it from writing reading notes?
4. Can the same document or section appear on several canvases?
5. Shared study access initially allows viewing and commenting. How does company-wide sharing interact with private source documents and their permissions? Which signed-in workspace members can comment?
6. Does this happen on the project canvas, within a document, or in another canvas view?
7. What should reading, printing, exporting, and AI access show when the visual arrangement differs from the structured document?
8. When the user chooses to bring source updates into their study space, how do notes stay associated with the relevant content? How are removed or substantially changed sections handled?
9. Study work can later be explicitly applied to the original. Which changes can be applied, who can apply them, is review required, and how are changes to the source handled? Discuss the workflow later; sharing alone does not apply changes.

A useful next discussion would follow one concrete example, such as an architecture document placed on the canvas and broken into sections beside an editable diagram.

## Document model and formats

- Confirmed: native documents and original-format uploads coexist on the project canvas, with optional explicit conversion where supported. Which uploaded formats need previews or conversion first? Which remain download-only initially?
- Confirmed: uploads open as in-project previews where supported, with a download option. How should files without a supported preview appear? Original-format editing remains a separate future discussion.
- Long-term ambition: broad format support, explicitly opening PowerPoint inside the system. Which formats matter first, and what does support mean for each: storage/download, preview/playback, conversion, or editing? For presentations, what fidelity is required for slides, speaker notes, animations, and embedded media? These details are not yet requirements.
- How does study mode work for uploaded files, and which formats support it? Does conversion keep a navigable relationship between the original upload and the resulting native document?
- Confirmed and clarified on 2026-11-21: Markdown-compatible document text, visual editing by default for people, and optional Markdown source editing. Most documentation is expected to be AI-written directly into this system. Repository Markdown is the user's current workflow, not the required storage model. No editor library is selected.
- Which Markdown dialect and formatting features are supported? How is unsupported imported or AI-supplied syntax preserved during visual editing?
- How are diagrams and other companion assets represented so documents remain useful outside the application?
- How are live document updates persisted, and how do AI updates interact with concurrent human editing? Repository synchronization is not required by the clarified workflow.
- Which formats must be imported first, and what fidelity is expected?
- How are diagrams, attachments, tables, code, and child documents represented?
- What content must remain portable outside this application?

## Workspace and canvas organization

- New projects start on a blank canvas with a Create document button. Clicking it opens an untitled empty document and automatically adds its card to the canvas. Where does the card appear?
- Canvas and editor navigation controls are confirmed in D059–D060. D061 defines how to create and remove connections.
- AI-created cards are placed automatically in an available canvas area and can be rearranged afterward. What placement behavior handles crowded canvases? AI agents do not need layout instructions.
- Document cards use a small content preview. How is preview content selected and rendered? Should cards show child-document indicators or support resizing?
- How should non-engineering departments use and name project/product areas while retaining customizable organization and global documentation? Do not assume a department hierarchy or change the agreed structure without discussion.
- Are “project” and “product” the same entity or different concepts?
- Can one installation contain several workspaces?
- Projects reference shared global originals without copying them, and references resolve to current content. How do these references appear on the canvas, and how do global-document permissions interact with project access?
- Are connection labels free text, configurable types, or both?
- Child documents are confirmed as always-visible separate cards. Defer their layout, parent-child visual treatment, and detailed navigation to the UI/UX discussion.

## Search

- Workspace-wide search includes company-wide publications. Members without project access can open the last published version directly. Which fields and content types should search index? How should search present the result when a member can access both the published version and the current project document?

## Archiving and deletion

- Archiving is separate from deletion; archived documents retain access and history while being separated from active content. How are archives shown on the canvas and in search? What happens to references and child documents?
- Can archived documents be edited or unarchived, and by whom? How should deletion work? No deletion or automatic retention policy is decided.

## Collaboration and access

- Normal document editing has immediate shared updates. Version 1 includes presence and live cursors. Shared study recipients initially view and comment. Collaborative study editing is deferred. What live comment updates are needed?
- Document history with human/AI attribution, earlier-version viewing, and restoration is confirmed. How are live edits grouped into versions, how long is history retained, and who can view or restore it? How does restoration interact with live editing, review status, and existing study spaces?
- Do study spaces, canvas layouts, and uploaded file replacements need their own history? Normal-document comments are confirmed separately from shared-study comments; how do permissions, anchoring, threads, resolution, and notifications work in each context?
- Review is confirmed as optional and independent of saving/access, with a version-aware review indicator. Who can mark a version reviewed, which statuses are needed, and how are subsequent unreviewed changes presented?
- Workspace membership and project access are confirmed: projects admit all workspace members or selected people/groups, documents normally inherit access, and company-wide access is separate. Which roles and actions are needed? How do document exceptions, global-document access, AI access, and company-wide sharing work? Personal studies remain private by default.
- Starting project roles are Viewer, Commenter, Editor, and Project admin. How do workspace-wide administration, custom roles, sensitive actions such as deletion, and overlapping group memberships work? Exact action permissions remain open.
- Workspace admins automatically read restricted projects; this does not expose unshared personal study spaces. What editing and administration powers should Workspace admins have? Workspace membership/group/settings management remains proposed rather than finalized in detail.
- Workspace admins can allow project creation by all members or selected people/groups. What is the default, and which initial role does the creator receive?
- Documents may be restricted further than their project. Who can configure exceptions, and how do restrictions interact with child documents, references, search, AI access, and admin access? Company-wide sharing remains separate.
- On an accessible project canvas, inaccessible documents display their title and a lock icon. Selecting the card displays a restriction message only. What additional metadata and connections, if any, are visible? Search and AI behavior remain open.
- Company-wide publication exposes the selected document and required display assets to signed-in workspace members. Project admins can publish or revoke company-wide access to documents within their projects. The company-wide link serves the last published version. How do private references appear to company-wide readers? How do admins select a version to publish, and who manages publication for global documents?
- AI agents act on behalf of the person who connects them. Their configured read-only or read-and-write scope further limits the person's current permissions. How are connections set up, managed, and revoked? Should independent agent accounts be supported later?
- How is content deliberately published, including linked documents and diagrams?

## Repositories and AI

- Local-first task flow agreed on 2026-11-22: a documentation request includes writing/updating local Markdown and sending completed content to the linked project without a second instruction. Explicit local-only drafting skips sending. Does this supplement or replace direct AI writes? How are transport, failures, retries, and local directory conventions handled? Sending is not continuous file watching or necessarily tied to Git.
- Confirmed for local-first updates: fetch the latest portal version before updating locally, check the version again when sending, reconcile newer edits before saving, and ask the user when changes conflict. How are checks implemented, reconcilable changes identified, and conflicts presented?
- Send failures retain local content, report “saved locally, not synced,” and allow retry; success requires system confirmation. How are pending sends tracked, are retries automatic or explicit, and how are lost confirmations reconciled without duplicate documents or updates?
- How should an agent working in a code repository create and update documents directly in this system? MCP is a candidate, not a finalized decision.
- A reusable code-project-to-documentation-project destination link, with explicit per-task override, is confirmed. Where is this configuration kept, how is it scoped to users/teams, and how does authorization apply? How does an agent identify the existing document within that project without unwanted duplicates?
- How are conflicting AI and human edits handled?
- AI updates preserve unrelated sections and teammates' notes. How are relevant sections identified and updated without overwriting concurrent human changes?
- AI updates must preserve the existing document's identity, links, and history, and ask when targeting is unclear. What identifiers and lookup behavior support this without accidental overwrites or duplicates?
- Is optional direct Git integration useful later? It is not required for the initial API documentation handoff and should not be assumed.
- How do AI tools discover project scope, read documentation, and submit changes?
- When can AI write directly, and when should review be required?
- How are descriptive documents distinguished from instructions intended for AI agents?
- How are canvas relationships and diagram meaning made accessible to AI?

## Delivery and project setup

- What is the product name?
- Who should be named as the MIT copyright holder?
- Version 1 scope and its two-person trial are agreed. D059–D063 cover navigation, connections, editor layout, live cursors, and shared canvas updates. Detailed visual styling and simultaneous moves of the same card remain open.
- D064–D067 cover first-admin setup, invite-only onboarding, copyable links, expiry, revocation, and email-and-password sign-in.
- What installation, upgrade, backup, and restore experience should it support?
- D068–D069 cover the frontend and backend stack. Validate the canvas library, collaboration server, sign-in library, and deployment tooling.
