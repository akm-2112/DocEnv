# Document revision history

Architecture agreed · 2026-12-13 · [Manual and automatic checkpoint APIs](../apps/api/README.md#document-revision-checkpoints) implemented. [Daily retention cleanup](../apps/api/README.md#revision-retention) is active. The timeline, named checkpoints, source filters and read-only previews are available. Inline comparison and confirmed restore are available for DocEnv-owned documents. Synced documents support **Restore visuals**.

[Decisions D089–D101](decisions.md) cover the agreed workflow. See the [restore rules](ai-and-repository-sync.md#restoring-a-revision) for permissions and ownership. D094 confirms standalone full Yjs checkpoints in PostgreSQL, separate counters for live changes, history and collaboration generations, and a fresh collaboration session on restoration. D095 confirms the simple retention policy. Repository text and embedded Mermaid are read-only. Each changed publication records a Repository sync revision. Edit the Markdown in Git and sync again to revert a change. Asset cleanup remains future work.

## Current save path

1. The [browser sync client](../apps/web/src/document-sync.ts) batches local Yjs changes, posts them over HTTP and retries temporary failures. A server-sent event prompts other tabs to fetch and merge the latest state. Presence travels separately.
2. [syncDocument](../apps/api/src/document-collaboration.ts) checks access and locks the PostgreSQL document row. It seeds missing Yjs state from editor JSON, merges updates in a temporary Y.Doc, validates the result and persists the encoded state and derived body JSON together. The encoded state currently has a 2 MiB limit.
3. The Yjs state contains the body, diagrams and diagramLinks. [Passage links](../apps/web/src/document-diagram-links.ts) refer to positions inside that state. The [title route](../apps/api/src/app.ts) writes the title separately. Uploaded image bytes live in [project_images](../apps/api/migrations/012_add_project_images.sql).
4. The current content_version advances when body JSON changes. A title edit or a diagram-only edit can leave it unchanged. The existing counter alone cannot guard a restore preview.

## Proposed storage

Keep one live document row and add immutable document_revisions rows in PostgreSQL. Use the existing Fastify process and database. No second collaboration server or queue is needed for the first implementation.

| Data | Purpose |
| --- | --- |
| Document ID, revision number, creation time, reason, optional checkpoint name and restored-from ID | List history without loading binary payloads. Use a unique document ID and revision number pair. |
| Title, full Y.encodeStateAsUpdate bytes and format version | Load a standalone historical document into an empty Y.Doc. Keep text, drawings and their original relative anchors together. |
| Live version captured, initiating user, contributing users and optional token or repository identity | Explain who changed the document and distinguish a checkpoint creator from its contributors. Never store token secrets. |
| Referenced asset IDs | Retain uploaded files while any current document or retained revision references them. External URLs alone cannot preserve remote image bytes. |

Decode into an isolated, read-only preview and derive Tiptap JSON for comparison on demand. Compare titles, body, diagrams and links. Keep the preview disconnected from live sync and undo. A format version allows future schema migrations. Never mutate an old revision to make it render.

Keep three distinct values on the live document.

- **Live version** advances on every accepted state change, including title, body, diagram and link changes. Use it for conditional writes and restore previews. Cover the existing JSON write route as well as collaboration and title routes. Exclude canvas movement and presence.
- **Revision number** advances when a history entry is saved. Many live versions can belong to one revision.
- **Collaboration generation** changes when a restore replaces the shared state. Concurrent Yjs edits in the same generation still merge normally. Require the generation on every write that could replay pre-restore data, including title saves.

## Capture and retention

Use a common transaction helper for all writers. Lock the document row, check current access, and persist contributor IDs and a due time with the first unsnapshotted human change. Further typing must not postpone that deadline. A periodic API task scans due rows, locks and rechecks them, snapshots the committed state and clears the pending interval atomically. Catch up after restart. Use a baseline before the first change so the first editing session is recoverable.

- **Human edits** create a checkpoint after 10 minutes of changes. Skip idle intervals and unchanged retries. A manual checkpoint captures the current saved state immediately. Flush the initiating editor’s pending title and body first.
- **AI updates and changed syncs** capture the result in the same transaction as the write. Preserve any pending human state first so reverting the automated change cannot lose those edits. Record the responsible user or repository. Unchanged syncs create no revision.
- **Restore** preserves the current state and records the restored result as a new revision, even between scheduled checkpoints. Reuse an existing current-state snapshot when possible.

Start with full snapshots so reading or pruning one revision does not require replaying a chain. Measure actual encoded sizes and revision counts during the trial. For example, 48 distinct 100 KiB checkpoints take about 4.7 MiB before database overhead or compression. Keep large uploaded files separate. Excalidraw scenes currently live inside the encoded state and therefore repeat in full snapshots.

Under D095, daily cleanup removes a revision only if it is older than 90 days, outside the latest 50 for that document and unnamed. Workspace admins can preview eligible counts and snapshot bytes and configure retention through the API. Cleanup runs once per UTC day in batches of up to 250 revisions. A final snapshot on session end remains a proposal.

## Storage growth discussion

### Local measurement on 2026-12-13

In a temporary PostgreSQL table, store fresh Yjs states made from three repository Markdown files, one paragraph per nonempty line. Compare the stored column sizes after insertion with and without Node gzip. Verify that decompressing each retrieved sample yields the original bytes.

| Sample | Encoded bytes | PostgreSQL stored bytes | Stored bytes with gzip first |
| --- | ---: | ---: | ---: |
| API handoff | 10,189 | 5,094 | 4,084 |
| Integration plan | 27,491 | 13,072 | 10,161 |
| Decision log | 30,351 | 14,059 | 11,065 |
| Total | 68,031 | 32,225 | 25,310 |

PostgreSQL alone reduced the sample payloads by about 53%. Precompressing saved another 21% relative to the stored baseline. These text samples exclude editing history, drawings, row and index overhead, logs and backups. Repeat with long-lived collaborative documents and large scenes before choosing a codec.

### Storage implementation proposals

- Start with PostgreSQL storage. Keep only one encoded payload per revision and derive preview JSON on demand. Track stored bytes and revision counts by project. Measure before adding application compression or splitting drawings into separate assets.
- Protect the latest 50 revisions per document and named checkpoints regardless of age. Keep every revision for 90 days. After that, remove only unprotected entries in small daily batches. Preview the affected count and bytes before shortening retention. Never prune live state.
- Skip unchanged automatic captures. Test cleanup with an inactive document, overlapping protections, concurrent restores and assets referenced only by old revisions. Recheck references before removing any uploaded asset.
- If a busy workspace outgrows the simple policy, consider thinning older automatic human snapshots first. Keep manual and automated change attribution intact. Decide that policy separately.

For capacity planning, multiply the number of actively edited documents by changed intervals per day, days retained and average stored payload size. Add immediate revisions and protected entries outside the window separately. At 100 active documents, 12 changes captured per day and 90 days, 20 KiB per snapshot costs about 2.06 GiB. At 200 KiB it costs about 20.6 GiB.

## Restore without replaying later edits

Y.applyUpdate merges changes. In a local experiment with the installed Yjs library, applying an older encoding to the edited document retained the newer text. Loading the encoding into an empty Y.Doc recovered the old text, diagram and relative anchor. Replaying a newer client state then brought back the newer text.

1. An authorized person previews a revision against the live version. A viewer can compare. Require an interactive editor or project admin session to confirm. Reject agent and repository credentials.
2. In one transaction lock the document, recheck access, ownership, revision membership and expected live version. On mismatch return a conflict and require a fresh comparison. Validate the selected state, schema, size and asset access before changing anything. Roll back the entire operation on failure.
3. Save the current checkpoint if needed. For a DocEnv-owned document, decode the selected bytes into an empty Y.Doc. Persist the restored title, encoded state and regenerated body JSON, keeping existing document identity and canvas metadata. Advance the live version and generation, then append the restore revision. Never roll counters back to historical values.
4. For a repository-owned document, keep the latest repository text and embedded Mermaid. Restore only DocEnv-managed visuals and reconnect links against current passages under D084. On synced documents the drawings and uploaded images belong to DocEnv, while Mermaid belongs to Git. Never substitute a full historical document for a visual-only restore.
5. After commit, notify document and canvas subscribers. Return the generation on every sync read so missed events are recoverable. Reject stale-generation writes under the same row lock. Ignore late responses from old requests.
6. A clean tab creates a fresh Y.Doc, editor, undo history and presence session, reloads the title and shows the restore notice. A tab with pending edits or an unsaved drawing pauses writes and keeps a recoverable local draft for comparison or export. Never discard it or silently replay it. A server checkpoint can protect only changes the server has received.

## History interface

D096 confirms the desktop layout. Revision history temporarily replaces the outline on the left. The center shows the selected document revision and the right panel shows visuals from that same revision.

### Preview and comparison

D097 confirms a read-only preview first. Selecting a revision shows its formatted content without change marks. A floating history toolbar replaces the formatting toolbar. Compare toggles an inline diff from the selected revision to the current document. Turning it off returns to the same preview. Comparing never modifies the live document.

Select a saved revision and toggle **Compare** in the floating toolbar. The reference is the current version captured when history opened or when you last chose **Current version**. Incoming changes offer **View latest** without shifting the comparison. Select the revision again after refreshing to compare against that newer state.

The comparison shows title and formatted body changes. Green plus signs mark additions and red minus signs with strikethrough mark removals. Document structure and formatting are part of the comparison. Moved blocks can appear as a removal and an addition. For a change that would split a Unicode grapheme, the whole text block is shown in both versions.

### Comparing visuals

D098 uses the same direction as the text comparison. In the right panel, show a green plus for additions, a red minus for removals and an amber change indicator for modifications. Give each indicator an accessible label. Leave unchanged visuals unmarked. Show removed items from the selected revision and added items from the current version.

For a modified visual, switch between Previous and Current inside the card or expand it to compare both versions side by side. Identify changes to linked passages separately so readers can distinguish a moved connection from a changed drawing. Defer Mermaid source diffs.

### Revision timeline

D099 places Current version above collapsible date groups, newest first. Expand Today initially and load older entries as the reader scrolls. Within a date, group consecutive automatic human snapshots from the same hour. Show contributors, time range and revision count. Expanding the group reveals every snapshot. Grouping never changes storage or retention.

Show named checkpoints, AI updates, repository syncs and restores individually. Each interrupts a run of automatic snapshots, even when filtered out. Use action metadata for descriptions without generating AI summaries.

Editors and project admins can use the plus button to name a checkpoint. Mark it with a bookmark and protect it from automatic cleanup. The filter offers All revisions, Named checkpoints, Human edits, AI updates, Repository syncs and Restores.

### Navigation and motion

Under D100, the history icon beside the save status opens a read-only view of the current version at the reading position. Expand a canvas card to full screen for history. Keep the selected preview stable while collaborators edit. Offer **View latest** when new changes arrive.

Back or Escape returns to the latest live document. Restore the original card or full-screen view, panel widths, open states and reading position. On phones, open the timeline in a bottom sheet and display the selected revision full screen with compact comparison and restore controls.

Initial timings are 300 ms for entering or leaving history, 180 ms for switching previews, 200 ms for expanding timeline groups and 250 ms for toggling comparison. Respect reduced-motion preferences.

## Restore confirmation

For a DocEnv document, select a revision and choose **Restore**. After confirmation, the version immediately before the restore is available in the timeline directly below the new restore entry. The [API](../apps/api/README.md#restoring-a-revision) preserves that version using the normal retention policy.

For a synced document, open **Revision history**, select a numbered revision, and inspect the drawings and images in the right panel. **Restore visuals** replaces the entire DocEnv visual set and its links. Selecting a revision with zero DocEnv visuals clears them after confirmation. The historical title, text and Mermaid shown in the preview are for context only. To undo, restore visuals from the entry immediately below the new restore.

Moved passages and confident matches after small wording changes reconnect automatically. For uncertain matches, expand **Needs relinking** and [review suggestions or select replacement text](ai-and-repository-sync.md#restoring-passage-links-after-sync).

Tabs without pending work reconnect automatically. A paused draft lives only in its tab. Before leaving, copy title or Mermaid drafts, export text through **More → Export Markdown**, and download unsaved drawings as Excalidraw files. **Open restored version** asks before discarding the draft. A reload or closing the tab can lose local work.


D101 uses a centered, rounded glass dialog. Show the document title, selected timestamp, author and checkpoint name when present. Explain that the current state will be saved automatically. Warn when other people are editing. Use explicit **Cancel** and **Restore document** buttons without requiring typed confirmation. For a synced document use **Restore visuals** and explain that repository content stays unchanged.

Disable repeated submission while the request is pending. If the document changed since preview, stop and offer **Cancel** or **Review latest changes**. Require an updated comparison and fresh confirmation. After success, return to live editing, notify collaborators and show **Revision restored successfully** with a **View history** action.

## Delivery and verification

1. Add storage and manual named checkpoints, including documents that have never initialized Yjs. Verify exact title, formatted text, tables, image references, drawings and anchors after restart.
2. Add scheduled capture, contributor tracking, history listing and isolated comparison. Verify simultaneous editors produce one scheduled revision, idle periods produce none, and a restart does not lose a deadline.
3. Introduce generation-aware sync before enabling restore. Test stale previews after title-only and diagram-only changes, two connected browsers, a disconnected tab with pending edits, old undo stacks, delayed requests and a missed event. Confirm a failed restore leaves both history and live state unchanged.
4. Test access denial, asset retention and recovery under the [project trial plan](ai-and-repository-sync.md#first-trial-with-docenvs-own-documentation). The [AI section writer](ai-section-updates.md) now preserves pending work and captures immediate revisions. Apply the same rules to the future sync writer.
