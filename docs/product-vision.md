# Product vision

Status: evolving planning document.

Last updated: 2026-11-23.

## Problem and purpose

The founder's company lacks a systematic place to collect and maintain documentation. Knowledge spans many repositories and many subjects. The platform should provide an understandable home for this knowledge, support people and AI working with it, and remain useful beyond this first company.

The target is company-wide: people in any department or field should be able to organize and work with documents and files, including work unrelated to software development. Engineering and the API documentation handoff are initial examples, not the product's defining audience. Human-only workflows must also be useful; AI is a supported participant, not a prerequisite for using the platform. Exact support for non-document file formats remains to be discussed.

Examples of content include API documentation, product documentation, system blueprints, architecture, developer guides, skills files, and AI agent guidelines. These are examples, not a fixed list of document types.

Potential non-engineering examples include HR onboarding, operational procedures, sales materials, marketing plans, and finance documents. These illustrate the company-wide scope and are not predefined categories or committed specialized modules. The agreed project/product organization and global documentation remain the starting structure; how different departments use or name that structure is open.

## Distribution and ownership

The product will be open source under MIT and designed for self-hosting. Each organization or individual can operate an independent installation. A service operated by the project author should not be required for the core installation to work.

Each installation controls its documentation and access. Content may be restricted or shared company-wide. Company-wide sharing requires a signed-in workspace account and is available to members across departments. Authentication technology remains open.

## Membership and project access

People have accounts in the company workspace. A project can be accessible to all workspace members or restricted to selected people or groups. Documents normally inherit their project's access rather than requiring individual access configuration. Company-wide publication of an individual document is a separate, deliberate choice.

Details of roles, editing rights, document-level exceptions, global-document permissions, AI credential management, and company-wide sharing remain open. Personal study spaces are private by default. Authentication technology has not been selected.

The agreed starting project roles are:

| Role | Main abilities |
| --- | --- |
| Viewer | Read documents and create private study work. |
| Commenter | Viewer abilities, plus comments on shared content where access permits. |
| Editor | Commenter abilities, plus creating/editing documents and managing canvas content. |
| Project admin | Editor abilities, plus managing project settings and access. |

These roles do not grant automatic access to another user's private study space. Detailed action permissions, custom roles, deletion, and workspace-wide administration remain to be discussed. Sharing a study space still grants recipients only view/comment capabilities under the current scope.

Workspace admins automatically have read access to restricted projects in their workspace without requiring a separate project invitation. This does not grant access to another user's unshared personal study space. Workspace-admin editing powers and detailed administration permissions remain open.

Workspace admins can configure who may create projects: all workspace members, or selected people and groups. The default setting and how the creator receives project permissions remain open.

Documents inherit project permissions by default, with an option to restrict individual documents further, such as a confidential budget in a broadly accessible project. Company-wide publication remains a separate choice. Who may set these exceptions, their effect on child documents, references, search, AI access, and admin access remains to be specified.

On a project canvas a user is authorized to enter, documents they cannot access appear as cards with the document title and a lock icon. Selecting the card displays “This document is restricted.” Viewing the document or its content preview requires permission. Additional metadata, connection rendering, and behavior outside the project canvas remain open.

AI agents act on behalf of the person who connects them, with a read-only or read-and-write scope. Each action requires both the person's current permission and the agent's configured scope. The linked project supplies context. The agent can read a restricted document only if the person can read it, and saving to the portal requires the person's edit permission as well as agent write access. Connection setup and credential management remain open.

Publishing a selected document company-wide grants signed-in workspace members access to that document and its display assets. The enclosing project, child documents, and connected documents retain their own access settings. Rendering of private references and authorization for shared assets remain open.

Project admins can publish individual documents and revoke their company-wide access within their projects. Editors can write and update documents under their existing permissions. Publishing and revoking company-wide access require Project admin permissions.

The company-wide link serves the last version a Project admin published. Project members with access can see current project edits. The company-wide version advances when a Project admin publishes a newer version.

Company-wide publication grants read-only access for now. Commenting on the project document follows the project's existing permissions.

## Workspace organization

After login, users enter a company or organization workspace that displays projects/products and provides a place for global documentation.

```text
Workspace
├── Global documentation
│   └── Company handbook, shared guides, and other cross-project knowledge
└── Projects / products
    ├── Project A
    ├── Project B
    └── Project C
```

Projects/products are the main organizing unit for project documentation. Categories, document types, and internal organization should be customizable rather than prescribed by the platform. This outline does not decide whether an installation supports multiple workspaces.

Projects can reference a global document without creating a copy. Multiple projects can point to the same original, and references resolve to its current content when it changes. This does not change the study-mode rule: personal study spaces retain their chosen source version until the user brings in updates. Global-document access permissions and reference appearance remain to be specified.

## Project canvas

Entering a project opens a visual canvas rather than a traditional dashboard. Documents appear as objects that users can arrange and connect. The user's reference is an ERD-style view, such as tables and connecting lines in dbdiagram, with documents taking the place of tables.

A new project starts with a blank canvas and a Create document button. No starter documents or connections are added automatically. Initial placement and other canvas controls remain to be discussed.

Clicking Create document opens an empty document immediately, with an editable “Untitled” name so the user can start writing. A corresponding document card appears on the project canvas automatically. Exact card placement and appearance remain open.

When AI creates a document, its card is automatically placed in an available area of the project canvas. People can rearrange it afterward; the agent does not need to supply layout instructions. The exact placement algorithm remains open.

Document cards show a small preview of their content rather than a large document reading surface. The preview selection, length, and rendering details remain open. Other proposed card features, such as a child-document indicator and resize controls, have not yet been confirmed.

Opening a document card animates a zoom into the editor, leaving part of the surrounding project canvas visible. Zooming out exits the document and returns to the project canvas. A separate full-screen button expands the editor to fill the screen.

On the project canvas, drag the background to pan, scroll or pinch to zoom, and double-click a card to open it. In the editor, scrolling over the page moves through the document. Use the Zoom out control or a zoom-out pinch over the visible canvas to return to the previous canvas position and zoom level. Exit full screen returns to the editor with the surrounding canvas visible.

Documents can contain child documents. They can also connect to other documents. Containment and connections are distinct relationships: a child belongs within its parent, while a line can connect documents across the canvas.

Child documents remain visible as separate cards on the project canvas rather than being hidden until the parent is expanded. Exact placement, parent-child visual treatment, and navigation details are deferred to the UI/UX discussion.

Simple connection lines are sufficient as a starting concept. Optional relationship labels, such as “related to,” “depends on,” or “explains,” are an accepted direction; their exact behavior is undecided.

In Version 1, selecting a card reveals a connection handle. Drag from the handle onto another card to connect them. Select a line and choose Remove connection to remove the line while keeping both documents.

A suggested layout is to place an ordinary Project Overview or Table of Contents document near the center and connect it to the main documents. The overview can explain the project and give readers a starting point. Teams can build this layout with the standard canvas controls.

## Structured documents and freeform work

The desired experience combines clear, well-structured documents with freedom to arrange material visually, especially when diagrams are involved.

The normal document is a continuous page where authorized users can write, edit, and draw. Changes update the shared original immediately, with live collaboration in the spirit of Google Docs. Continuous-page behavior does not yet specify detailed layout or drawing controls.

A separate mode supports reading, studying, and working through documents like a whiteboard. “Study mode” is a working name, not the final product terminology. Users can take notes, draw, write, comment, and arrange material privately by default. This work does not automatically change the original document. Users can choose to share study work with selected workspace members or company-wide. Detailed sharing and source-access rules remain open.

Each user has one personal study space per document. Reopening Study mode returns to that same saved space rather than creating another study. Multiple separate studies for the same user and document are outside the agreed model.

For now, sharing a study space lets recipients view and comment. They cannot edit the owner's study content, draw on it, or rearrange it. Collaborative study editing is deferred for possible expansion later. Commenting requires a signed-in workspace account. Detailed commenting permissions for company-wide studies remain open.

The study space keeps the source document version the user started studying. Later edits to the original do not automatically replace that version. The user can choose to bring in source updates; how to reconcile those updates with existing notes, drawings, and arrangements remains to be designed.

Study work can later be applied to the original through an explicit action. The detailed workflow, including what can be applied, permissions, review, and handling source changes, will be discussed later. Sharing study work does not itself apply its changes to the source.

Project navigation, the normal live document, and private study work are distinct concepts; the exact screens and transitions remain open. Study mode uses a stable source version conceptually, but its storage representation is undecided. Whether it uses the project canvas or a separate view, how excerpts work, and how annotations are reconciled when the user brings in updates remain open.

## Content and collaboration goals

### Native documents and uploaded files

The system distinguishes native documents, created or edited through its visual editor with Markdown-compatible text, from uploaded files that retain their original format. PDFs, spreadsheets, presentations, and images are examples of uploads, not a finalized supported-format list.

Both native documents and uploaded files can appear on the project canvas and connect to other content. Uploading a file does not automatically convert it. Where conversion is supported, users can explicitly create an editable native document from an uploaded file. Conversion coverage and fidelity, upload previews, and study-mode behavior for uploads remain open; this decision does not imply native editing of every uploaded format.

Opening an uploaded file previews it within the project where the format is supported and provides a download option. Previewing does not automatically convert the file into a native document. Editing an upload in its original format is a separate capability for later discussion; supported preview formats and the experience for formats without a preview remain open.

The user's long-term goal is broad file-format coverage so people can open their working files inside the system, explicitly including PowerPoint presentations. “Support every file type” is a product ambition, not a guarantee that arbitrary formats can all be previewed or edited. File storage/download, in-system preview or playback, conversion, and original-format editing are distinct levels of support. Specific formats, fidelity expectations, limits, and implementation order remain to be defined. Original-format editing is not implied by this clarification.

### Authoring and integrations

The user expects most documentation to be written by AI. On 2026-11-21, they clarified that repository Markdown describes their current workflow, not a requirement for the new product. The intended workflow is for an AI agent working on code to create or update documentation directly in this system, possibly through MCP. Documentation does not have to be written into a code repository's `docs/` directory or synchronized from Git.

On 2026-11-22, the user proposed an alternative: let the AI write documentation in a local repository directory first, then sync the completed content into the system. The current preference is for readers to see completed AI content rather than partial generation. This local-first route is under discussion; it does not yet replace direct writing or require a hosted Git integration. Sync triggers, local directory conventions, source ownership, and handling later portal edits remain open. The underlying goal is still to remove manual copying and file-sharing work.

For updates through this local-first route, the AI must fetch the latest portal version before updating its local document, preserving teammates' current contributions rather than treating a stale local file as authoritative. When sending, check the portal version again. If it changed, reconcile the newer portal edits before saving; if changes conflict, ask the user rather than overwrite them. The implementation of version checks, reconciliation, and conflict presentation remains open.

In the agreed local-first task workflow, asking the AI to document something includes writing or updating local Markdown and sending the completed content to the linked documentation project, without a second upload instruction. An explicit request to draft locally only stops before sending. Sending respects the document's access permissions and does not automatically publish it company-wide or mark it reviewed. This is task-completion sending, not continuous file watching or a requirement to sync every repository change. The transport and whether direct writing is also supported remain open.

If sending fails, retain the local document and clearly report “saved locally, not synced,” with the ability to retry. The agent must report sync success only after the system confirms it. Automatic retry policy, pending-state storage, and handling uncertain outcomes such as a lost confirmation remain to be designed; this decision does not imply a background sync service.

Confirmed format direction: Markdown-compatible document text, with a visual editor as the default human writing experience and optional Markdown source editing. People can type normally and format directly without learning Markdown syntax. AI can supply Markdown to the system, and people can read it as a formatted document. Visual edits should remain representable as supported Markdown. The exact dialect, supported features, internal collaboration storage, and integration interface remain open. No editor library has been selected.

### Initial workflow: API documentation handoff

Today, an AI agent implements API code and, when asked, writes Markdown documentation for frontend developers, including request and response details. The user then has to send the Markdown file manually or move its content into a shared tool such as Google Docs so others can read it.

The desired experience removes that extra handoff: the agent writes the API documentation into the appropriate project in this system, and authorized frontend developers read it there. The agent should also be able to read project documentation when needed. MCP is a proposed integration mechanism, not a finalized protocol decision. How an agent identifies the right project/document, authenticates, and handles updates remains to be discussed. Writing documentation on request does not yet imply automatic documentation updates after every code change.

A working code project can be linked once to a documentation project as its reusable default destination for AI reading and writing. The user can explicitly choose another destination for a particular task. Several code projects can point to the same documentation project. This link identifies documentation context; it does not require writing documents into code repositories or synchronizing Git files. For non-coding work, an AI tool can likewise operate within a selected documentation project. Configuration location, access controls, and document selection within that project remain open.

When asked to update documentation, the agent should identify and update the existing document rather than create a duplicate, preserving its identity, links, and history. If it cannot confidently identify the intended document, it should ask the user rather than overwrite an uncertain match. Document identifiers, lookup behavior, and concurrent-update handling remain to be designed.

AI updates should change the relevant sections and preserve unrelated content, including teammates' notes, rather than replace the whole document by default. How sections are targeted and how concurrent or overlapping edits are reconciled remains open.

Diagrams, freeform drawings, canvas layout, and study annotations may require companion assets or metadata beyond the Markdown text. How those assets are stored, linked, and kept portable is undecided. Moving between AI-supplied Markdown, source editing, and visual editing should preserve supported content; handling unsupported syntax must be considered.

- Support multiple input formats and conversion into a standard representation.
- Use Markdown-compatible document text, with direct visual formatting for human authors; final format details and editor behavior remain open. Markdown does not require repository-based document storage.
- Support text-defined diagrams and freeform diagrams or drawing in an Excalidraw-like style. No diagram technology has been selected.
- Support immediate shared updates and live collaboration in the normal document. Version 1 includes presence and live collaborator cursors. Study mode is private by default and shareable by choice, with view and comment access for recipients initially. Collaborative study editing is deferred. Collaboration transport remains open.
- Support agents working across company code repositories in reading and writing project documentation through this system. Direct Git integration is not required for the clarified workflow and has not been selected.
- Let authorized AI tools read project knowledge and write documentation directly. The interface, permissions, and review model remain open.

Visual freedom and readable, structured content are both goals. Their coexistence must be explored rather than assuming a freeform layout alone can represent document meaning for AI or exports.

## Finding information

Provide workspace-wide search with the option to narrow the scope to a project. Results open the matching document or file in its canvas context when the user has project access. Company-wide publications are discoverable by signed-in workspace members even when the enclosing project is restricted. Those readers can open the last published version directly from search. Search must respect access permissions. Which fields and types of content search indexes remains open.

## Comments and discussion

Normal documents support comments for team discussion without requiring Study mode. Comments on a normal document belong to that document; comments on a shared study space belong to that study space. These are separate discussion contexts. Exact commenting permissions, anchoring, threads, resolution, and notification behavior remain open.

## Optional review

Review is optional and independent of live saving and access permissions. A person or AI can write a document that authorized teammates read immediately; review is not a universal prerequisite for sharing. Teams can also review a document before relying on it. Completing AI generation or saving a document does not automatically mark it reviewed.

An optional review indicator should reflect the version actually reviewed. If a reviewed document changes, readers should be able to distinguish the newer, unreviewed changes from the reviewed version. Exact statuses, reviewer permissions, and UI remain open. Review status does not grant company-wide access or otherwise change who can read the document.

## Document history

Keep a history of document changes showing who changed what and when, including changes made by AI agents. Users should be able to view earlier versions and restore one when needed, subject to access permissions. Version grouping during live editing, attribution details, history retention, restoration behavior, and the history UI remain open. This decision concerns document history; history for study spaces, canvas layouts, and uploaded file replacements has not yet been specified.

## Archiving

Documents that are no longer current can be archived separately from deletion. Archived documents remain accessible with their history, subject to existing permissions, but are separated from active content. Archive presentation, search inclusion, effects on references and child documents, editing rules, unarchiving, and deletion behavior remain to be discussed. No automatic archive or deletion policy has been selected.

## Development approach

Discuss the product in depth before implementation. Build step by step and module by module. Use the founder's company as the first real use case without hard-coding its organization into the product.

### Version 1

On a fresh installation, the server console prints a one-time setup link. The installer opens it in a browser, names the workspace, and creates the first Workspace admin account. After setup completes, the link is consumed and teammates join through invitations.

- Workspace: invite-only onboarding. The first Workspace admin sets up the workspace and creates a project. To invite a teammate, the admin selects View or Edit access and copies a single-use project link. Unused links expire after seven days. Admins can revoke an unused link or create a replacement. New teammates set up an account with an email address and password. Existing members sign in to accept the invite. Both land on the project canvas after accepting. Company single sign-on is a later consideration.
- Canvas: open a blank project canvas, create an untitled document, and move and connect cards with small content previews. Cards, their positions, and connections update live for teammates viewing the same canvas. Each teammate controls their own pan and zoom.
- Editor: write on a continuous page with an editable title at the top and a compact toolbar for formatting and inserting content. Support headings, lists, links, images, and code blocks. Save automatically, show save status, and support Markdown import and export.
- Live editing: two people with edit access can edit the same document simultaneously and see each other's changes and cursor positions live. Show who is present.

In the first trial, two teammates open a project, create, move, and connect documents, and see the canvas changes live while controlling their own views. They edit one document together, then reload and verify that the shared layout and document edits were saved.

Later releases will address Study mode, AI sending, company-wide publishing, advanced file previews, Markdown source editing, and full version history. Version 1 uses React with Vite, Tiptap, Yjs, and a TypeScript API on Node.js with Fastify, backed by PostgreSQL. Hocuspocus remains a candidate pending permission, live-editing, and persistence checks. The data model and the order of later releases remain open.
