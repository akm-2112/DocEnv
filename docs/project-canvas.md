# DocEnv project canvas and document explorer

**Approved design. Phases 1 to 7 implemented locally.** [D128–D130](decisions.md) amend the [0.1 beta scope](0.1-beta-engineering-checklist.md). [Feature status](../FEATURE_STATUS.md) describes what works today. This design takes precedence over earlier canvas choices about creation, dragging, connections and navigation.

A team can draw a boundary around its backend guides, label an external service and show which API calls it. A reader can follow the arrows or open the same guides by name in the explorer. The frame organizes the documents in both views. Detailed diagrams linked to passages still belong in the document's Mermaid and Excalidraw panel.

## Current interaction engine

[Phase 2](../apps/web/src/use-canvas-interactions.ts) supports individual and group card movement and resizing, marquee and additive selection, keyboard controls, touch panning and pinch cancellation. Select cards, then drag the circular corners or press Alt/Option + arrows. Shift increases the keyboard step to ten units. Press ? for the active shortcuts. [Personal history](../apps/web/src/canvas-history.ts) covers layout and connection changes in the current project tab. It skips stale operations and clears on reload. Editing requires the matching API and web builds on migration 025.

[Phase 3](../apps/web/src/canvas-drawing.tsx) adds rectangles, ellipses and text with labels, named colors, fill, stroke, text size, bold and alignment. A label edit applies to the latest version of the shape, so a teammate can move or recolor it meanwhile. If the text itself changed, the shape was removed or the save failed, the editor stays open and asks what to do. An open label is kept only in the current page. Reloading or an expired session discards it.

[Phase 4](../apps/web/src/canvas-arrows.ts) replaces the document-only lines with one connection system. Ends attach to documents and shapes or stay free. Arrows support four directions, straight and elbow routes, labels, color and stroke. An object that surrounds the other end does not capture an arrow. Connections sit behind objects, except when an end is free or a shape's fill would hide the whole line. Two objects share one connection. Free arrows do not join group selection or movement yet.

[Phase 5](../apps/web/src/canvas-frames.ts) adds frames and the shared [document explorer](../apps/web/src/document-explorer.tsx). Moving, wrapping, resizing and removing a frame each save with their membership changes and undo as one step. The canvas and the full-screen editor use the same list, filter and grouping. Preferences stay in the browser, per account and project. Documents placed automatically from Git avoid frames. Free arrows inside a frame stay in place when the frame moves.

[Phase 6](../apps/web/src/canvas-snap.ts) adds [snapping and guides](../apps/web/src/canvas-snap.ts), [layer order](../apps/web/src/canvas-stack.ts), 10–400% zoom with short animated transitions, a view menu, the Document tool, document actions above a selection, a collapsible toolbar and a one-row header with project and account menus. One layer step passes the next overlapping item. Plain ] and [ mean front and back, because browsers reserve Shift + Cmd + brackets for switching tabs. Project settings and Account pages join the header with the Settings work.

Use the [web guide](../apps/web/README.md) for current controls. A follow-up adds [copy, cut, paste and duplicate](../apps/web/src/canvas-copy.ts) for drawings and their arrows, [context menus](../apps/web/src/canvas-menu.tsx) with a long press on touch, and free arrow ends that move with their frame. A full bottom sheet for formatting remains planned below.

Phase 7 verifies [conflicts, access changes](../apps/api/test/canvas.test.mjs), restarts, upgrade, recovery and large projects. The canvas now shows a lost connection, blocks shared changes until it returns, offers a version-checked retry for a failed change and applies access changes without a reload. New drawings and undo wait for a save in progress. [Trash](../apps/api/src/document-trash.ts) now covers document deletion, mixed selections, frames and Git-owned documents. See the [evidence](0.1-beta-engineering-checklist.md).

## Release boundary

| Target | Work |
| --- | --- |
| 0.1 beta | React and SVG shapes, text, frames, unified arrows, rounded styling, floating toolbar, basic snapping and guides, shared frame-based explorer with flat view in canvas and editor, committed shared changes, conflict protection and personal undo/redo. |
| 0.2 | Live canvas cursors and movement previews, temporary manipulation locks, collaborator avatars and following, minimap, advanced alignment and spacing. Target nested and collapsible frames in this phase. Keep contextual document diagrams on the roadmap. |
| Later refinements | Explorer drag and drop, rotation, custom colors, copy style, PNG/SVG export, freehand, canvas image placement, sticky notes, presentation, complex routing, semantic relationship types, offline editing and persistent canvas history. |
| Timing open | Semantic zoom, persistent position locks and additional conveniences below. These do not block 0.1. |

Keep the existing release gates for account recovery, permissions, Trash, backup, upgrade, security and licensing. The detailed interaction design below spans releases.

## Workspace

~~~text
 DocEnv / Workspace / Project ▾                 Search  Settings  Theme  Avatar
 ─────────────────────────────────────────────────────────────────────────────
 ◧ Documents   ⇅  + │
   Filter           │    Backend
                    │    ╭──────────────────────────────────────────╮
 ▾ Backend          │    │  ╭──────────────╮       ╭─────────────╮  │
    API guide       │    │  │  API guide   │─uses─→│    Redis    │  │
    Database        │    │  ╰──────────────╯       ╰─────────────╯  │
                    │    │  Database                                │
   Overview         │    ╰──────────────────────────────────────────╯
                    │
                    │       ( ↖ Hand │ Doc ▭ ○ ↗ T Frame │ ↶ ↷ )    − 100% + Fit
~~~

- The logo returns to the workspace. Use the project menu to switch projects and reach Visual Link Health. Keep search, project settings, theme and avatar actions in the header. Account, Developer and sign out live under the avatar.
- Start blank. Put Create document in the bottom toolbar. Keep zoom controls at bottom right. Keep the static grid, dots or plain background independent of pan, zoom and snapping.
- Use a collapsible glass pill centered in the available canvas. Group Select and Hand, creation tools, then Undo and Redo. Use small icons, accessible names, shortcut tooltips, blue active states and subtle motion. Scroll horizontally on narrow screens. Viewers keep navigation and inspection. Hide editing tools and enforce permissions on the server.
- Keep the document zoom transition and full-screen option. Closing returns to the previous viewport. Opening a card, typing in the editor or accessing revision history must not trigger canvas edits.

## One explorer in two places

| Action | Result |
| --- | --- |
| Open the explorer | Toggle below the header at the left edge, or inside the open panel. Start collapsed. Remember width and visibility per user and project. Use a 260 px default, 200–420 px range, draggable divider and 250–300 ms transition. Preserve the canvas focal point. Use an overlay on phones. |
| Browse by frame | Show frames containing accessible documents as expandable groups. Show unframed documents at the root. Hide empty groups, drawings, arrows and text. Membership, renames and frame removal update both views. Collapsing a group is personal and leaves the canvas unchanged. |
| Browse all documents | Switch to a flat list without moving anything. Sort by name ascending or descending, recently updated or recently created. |
| Find a document | Filter document and frame names locally. Keep the centered project search for titles and content. Respect access in both. |
| Click an entry | Open the document directly. Clicking a frame name navigates to it. Its chevron expands or collapses the list. Hover highlights the corresponding card or entry. |
| Locate on canvas | Use a dedicated icon to return from the editor safely, center the card, zoom if necessary and briefly highlight it. Preserve unsaved work during navigation. |
| Switch inside the editor | Use Documents, Outline and History tabs in the existing left panel. Keep diagrams on the right. Reuse the same project data, filter and grouping logic. |

Frames are organizational, independent of document ownership, permissions, repository paths and parent/child document relationships. There is no parallel folder system.

## Tools and gestures

| Tool | Interaction |
| --- | --- |
| Select | Click to select, click blank space to clear, drag blank space for a marquee, Shift-click to toggle membership. Drag selected objects together. Double-click a document to open. |
| Hand | Drag to pan. Space-drag and middle-button drag pan temporarily. Two-finger trackpad motion pans. Pinch zooms toward the pointer. |
| Document | Follow the pointer with a translucent card preview. Click to place and open an untitled document. Cancel without creating anything. Keep automatic placement for agent-created cards. |
| Rectangle and ellipse | Click for default size or drag to size. Shift constrains to a square or circle. Double-click to edit a label. Use circular resize handles. |
| Text | Click and type, expand as needed, Enter for another line, Escape or click away to finish. Double-click to edit. Wrap multiline labels inside shapes. |
| Arrow | Draw between objects or free points. Drag a handle to connect directly without switching tools. |
| Frame | Draw a named container or wrap a selection. Use separate plain rectangles for non-container geometry. |

Return to Select after creation. Double-click a drawing tool to keep drawing until Escape. Escape cancels an active gesture before clearing selection. Keep last-used styles personal. Tool locking, persistent position locking and temporary collaboration locks have different purposes.

### Frames

- Dragging an object into or out of a frame changes membership on drop. Creating a frame around selected objects preserves their positions. Use one level in 0.1.
- Drag the title or border to move all members together. Empty interior space permits selection. Move each member once, including when selected alongside the frame. Translate internal arrows and recompute external attached ends. Commit and undo as a unit.
- Resize the boundary without scaling contents. Release objects that fall outside. Expanding over unrelated objects leaves them independent. An object belongs to the frame containing its center. Where frames overlap, the top one wins. Moving a frame over other objects does not capture them. A new frame gathers unframed objects whose centers are inside, or only the selected objects when wrapping a selection.
- Double-click the title above the top left to rename. Highlight valid drop targets. Deleting the boundary releases members and removes only edges attached to the frame itself. Preserve links among members.
- Later, support nested frames and collapsing a frame to a named summary with a count.

### Connections

Use one system for legacy lines and arrows. Preserve existing labels and render old connections without heads. Their stored endpoint ordering has no directional meaning. New arrows default forward. Offer no head, forward, reverse or both. Store endpoint order explicitly.

- Each end can be free or attached to a document, shape, frame or text. Highlight targets, snap to the nearest edge and follow moving objects. Alt/Option bypasses snapping. Drag either endpoint to detach or reconnect.
- Support straight lines by default and rounded elbows. Use open chevrons with rounded tips, joins and caps. Leave a small gap at the border. Defer curves, manual waypoints and obstacle avoidance.
- Double-click to edit an optional free-text label. Show at normal zoom, hide when zoomed out and reveal relevant labels on hover or selection at any zoom. Keep existing connections editable.
- Removing a connector preserves both endpoints. Removing a drawing removes its attached connectors. Undo restores the affected set together when safe.

## Visual language

Use the lowercase geometric wordmark and blue underline. Follow the [website palette and type](../apps/site/src/styles/style.css) while preserving pure white and black canvas backgrounds. Use brand blue for selection, focus, guides, snapping and active tools. Track broader application theme alignment separately.

| Token | Light | Dark |
| --- | --- | --- |
| Brand | #2F5BFF | #6F93FF |
| Paper | #FAF9F4 | #161716 |
| Ink | #1D1E1B | #F6F5EE |
| Muted | #606159 | #BABBB5 |
| Border | #C7C7BE | #454641 |

- Use Space Grotesk for frame titles and large headings, Inter for labels and cards, IBM Plex Mono for technical annotations and measurements. Include Myanmar fallback. Offer 14, 18, 24 and 36 px text, regular/bold and left/center/right alignment.
- Default radii in canvas units are 16 for rectangles, squares and cards, 24 for frames, 12 for elbow bends and 8 for labels. Clamp for small shapes. Use 16 px contextual toolbars, pill-shaped main controls and a thin selection outline with an 18 px radius, a small gap and circular handles of constant screen size.
- Store named colors and styles so teammates can view the same objects in different themes. Offer neutral, red, orange, amber, green, blue, purple and pink. Orange is an optional drawing color. Verify contrast in both themes. Use transparent, soft (default) or solid fill with readable foreground. Frames get an especially subtle tint, muted border and no shadow.
- Offer 1, 2 (default) and 4 unit strokes, solid (default), dashed or dotted. Use rounded caps. Avoid heavy shadows and textured strokes.
- Float contextual controls above the selection. Shapes get stroke, fill and text. Arrows get stroke, direction, routing and label. Frames get name and color. Documents get Open, Copy link, Connect and More. Multiple selection gets applicable arrangement, framing and deletion actions.

## Arrangement and navigation

- Snap to nearby edges and centers by default within about six screen pixels at any zoom. Show temporary 1 px blue guides during drag and resize. Remove on release. Alt/Option bypasses snapping. Shift-drag constrains movement to one axis. Optional 16-unit grid snapping starts off and works independently of background choice.
- Use keyboard nudges of 1 or 10 units. Offset duplicates by 24 units. Copy, paste and duplicate drawing objects without silently creating documents.
- Keep frames behind connections, then documents, shapes and text in a freely ordered band. Keep interaction controls above everything. Support forward, backward, front and back within a band.
- Advanced alignment in 0.2 includes matching dimensions, equal spacing with temporary distances, resize measurements, six alignments and horizontal/vertical distribution of three or more objects.
- Object context menus expose applicable copy, duplicate, arrange, frame, lock and delete actions. Blank space offers create, paste, select all, fit, reset, background and snapping. Long-press is the touch equivalent. Persistent locks, when introduced, protect position, size and deletion. Editors can unlock. Opening, connecting and document editing remain independent.
- Target 10–400% zoom with smooth fit-all, fit-selection and 100% reset. Remember the personal viewport. The zoom menu also exposes background, snapping and eventually minimap visibility.
- The optional minimap starts hidden. Show silhouettes, frame outlines, connections and a blue viewport rectangle. Click to navigate or drag the viewport. Omit labels and previews.
- Candidate semantic zoom bands are full previews at 80% and above, title and icon at 45–79%, simplified cards at 20–44%, then silhouettes and prominent frame titles. Preserve geometry and edge anchors throughout.

## Storage, collaboration and recovery

Keep [React and SVG](../apps/web/src/canvas-viewport.tsx) with a shared world transform, local camera and screen-space controls. Extend [project synchronization](../apps/web/src/project-canvas.tsx). The [existing schema](../apps/api/migrations/008_add_canvas_layout.sql) stores coordinates on documents and connects ordered pairs of document IDs. Preserve IDs, positions, labels, deep links and existing editor behavior through migration.

[Migration 021](../apps/api/migrations/021_canvas_objects.sql) materializes legacy centers before dropping the old coordinate columns. A card uses its document ID as its object ID. Web and Git creation write both rows together. Connections retain canonical document pairs and gain an ID, a version and a direction defaulting to none. The current API exposes document cards and their lines. [Migration 023](../apps/api/migrations/023_canvas_arrows.sql) adds free endpoints, routes and styles. [Migration 024](../apps/api/migrations/024_canvas_frames.sql) adds frame membership and document update times. [Migration 025](../apps/api/migrations/025_canvas_layers.sql) puts documents, shapes and text in one freely ordered layer without changing how existing canvases look.

[Canvas writes](../apps/api/src/canvas-objects.ts) compare opaque UUID versions under ordered row locks. A batch accepts up to 1,000 distinct objects. A failed check leaves every member unchanged. Clients capture the original version at drag or label-edit start. A conflict returns HTTP 409 and triggers a refresh. See the [API upgrade notes](../apps/api/README.md) before starting older installations.

The target object model has a stable ID, project, type, position, dimensions, style, order, optional frame, version and a reference for document cards. Maintain stable document identity and independent content. Connectors need two ordered endpoint records, attachment or coordinates, routing, heads and optional text. Decide the remaining frame schema in its phase.

~~~mermaid
sequenceDiagram
    participant A as Editor
    participant S as Fastify API
    participant P as PostgreSQL
    participant B as Teammate
    A->>A: Preview gesture locally
    A->>S: Submit one completed operation with versions
    S->>P: Check access and affected versions in one transaction
    alt Valid change
        P-->>S: Commit all affected objects
        S-->>A: Confirm saved change
        S-->>B: Publish canvas event via SSE
        B->>S: Refresh shared state
    else Conflict or denied access
        S-->>A: Reject operation and reconcile safely
    end
~~~

- Keep document content collaboration on Yjs. In 0.1 use HTTP and SSE for completed canvas changes. Enforce project access for reads, writes and streams. Reject cross-project references and stale writes. Never send unfinished gestures as saved changes.
- Share positions, styles, order, membership, connectors and eventual object locks. Keep selection, camera, theme, background, snapping, explorer preferences and last-used style personal.
- Keep 100 completed actions per person per canvas session, separate from editor history. One gesture equals one undo, including group moves, resize, styling, wrapping, connection changes and dependent removals. Clear redo on a new local action. Protect undo and redo with version checks. Explain conflicts and preserve newer teammate changes. No persistent canvas revisions in 0.1.
- Confirm deletion whenever documents are selected. Show document and drawing counts. Move eligible documents to Trash, preserve recoverable links and restore where endpoints survive. Drawing deletion alone is immediate and undoable. Keep document duplication explicit. Resolve Git-owned deletion and mixed selections before enabling destructive actions on those documents.
- Show saved, saving, reconnecting, offline and failed states with retry. While disconnected, block new shared edits and preserve unfinished local work for recovery. Revalidate before retrying.
- In 0.2 add transient cursors, names that fade while idle, collaborator colors, selections, active avatars, optional cursor hiding, preview messages and teammate following. Acquire temporary locks on manipulation or label editing, including affected frame members. Selection alone takes no lock. Expire locks on disconnect or inactivity and keep version checks. Evaluate transport separately.

## Mobile editing · option B

Phones open in Hand. Tablets and desktop start in Select. A single tap selects, double-tap opens a document full screen on phones or edits a shape label, and tapping blank space clears selection. Use one finger on blank space to pan, drag selected objects in Select to move and drag with a drawing tool to create. Two fingers pan and pinch. Long-press opens contextual actions.

Support drawing, movement, resizing, connections and styling. Use a bottom sheet for formatting, a horizontally scrolling tool row and touch targets of at least 44 × 44 CSS pixels. Keep the explorer in a drawer and dismiss it on navigation. Simplify advanced controls on phones. Verify that a second finger cancels an unfinished drag before navigating.

## Implementation order · option A

Complete canvas work before the remaining Settings work. Verify each increment and keep existing projects usable throughout. Integrate final document deletion when Trash is available.

1. Establish object storage, legacy data migration, geometry, versions and access checks.
2. Build the interaction engine, selection, resize, input routing, gestures and personal history.
3. Add shapes, text, theme-aware styles and toolbars.
4. Add arrow directions, edge binding, labels, elbows and reconnection.
5. Introduce frames and the shared explorer in canvas and editor.
6. Polish snapping, stacking, zoom, header, preferences and phone layouts.
7. Verify two-session conflicts, permission changes, restart, upgrade, recovery and large projects. Deletion was rechecked with Trash.

## Keyboard conventions

The desktop conventions above are the design baseline. Use these defaults after checking browser and OS conflicts. Route keys to the active dialog, text field or editor before canvas actions. Preserve browser zoom and history shortcuts. Provide a keyboard reference with ? and Enter to open a card or edit a label. Use Cmd on macOS or Ctrl elsewhere.

| Context | Proposed inputs |
| --- | --- |
| Canvas tools | V Select, H Hand, D Document, R Rectangle, O Ellipse, A Arrow, T Text, F Frame |
| Selection | Arrows nudge, Shift increases distance, Delete/Backspace removes, Escape cancels, Cmd/Ctrl + A selects all |
| Drawing actions | Cmd/Ctrl + C/V/D copy, paste or duplicate. Cmd/Ctrl + Z and Shift + Cmd/Ctrl + Z undo and redo. |
| Layer order | Cmd/Ctrl + brackets moves a step. Add Shift for front/back. Check browser history conflicts. |
| Navigation | Cmd/Ctrl + K search, Cmd/Ctrl + B explorer, +/− zoom, 0 reset, 1 fit all, 2 fit selection, M minimap when available |

Check touch alternatives for keyboard modifiers during interaction design. Retain accessible alternatives for pointer-only actions.
