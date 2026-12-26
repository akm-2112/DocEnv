# DocEnv web app

Start the [local API](../api/README.md), then run from the repository root:

```sh
npm ci --prefix apps/web
npm run dev --prefix apps/web
```

Open `http://127.0.0.1:5173` and sign in with the first admin account. During development, Vite forwards auth and project requests under `/api/` to the Fastify API on port 3000.

The **Appearance** button in the top bar switches between Light, Dark, and System. System follows your device, and DocEnv remembers your choice in this browser.

Enter a project name and choose **Create project**. The workspace refreshes its project list after the API saves the new project.

As a workspace admin, open **Settings** (the gear button), choose **Project members** and pick the project. Under **Invite someone new**, select **View** or **Edit** access, and choose **Generate invite link**. Use **Copy link** to share it. Each link can be redeemed once and expires after seven days. Under **Active invites**, choose **Revoke** to invalidate a link or **Replace** to invalidate it and generate a new link with the same access.

Open a project invite link in the browser. Create an account if you’re new. Otherwise choose **I already have an account**, sign in and choose **Accept invite**. Both paths open the project canvas. You can also open authorized canvases by selecting the project name in the workspace. [API invite instructions](../api/README.md)

Choose the gear button at the top right for **Settings**. **Account** lets you change your display name, theme or password. Changing the password signs out your other devices. You can also sign them out without a new password. **Workspace members** lists everyone. Admins can change roles there, and deactivate or reactivate people. The key button creates a password reset link for a member. Recover an admin [on the server](../api/README.md#password-recovery). **Project members** shows who can open a project. Admins can switch View and Edit, remove people and add someone who is already in the workspace. **Developer** manages personal tokens and SSH keys, shows when each was last used and has setup commands for the CLI and MCP. A new token stays on screen until you choose **Done**. An expired session is checked again before the app asks you to sign in.

## Working with the project canvas

Press **?** on the canvas for shortcuts. Choose **Select** (V) to drag a selection box, Shift-click cards to toggle membership or use the multiple-selection button. Drag a selected card to move the group. Drag a circular corner to resize, holding Shift for proportional scaling. Shift also constrains a move to one axis. Escape cancels a gesture. Arrow keys move by one unit, Shift increases the step to ten and Alt/Option + arrows resizes. Press Ctrl/Cmd + A to select all cards.

Use **Hand** (H), Space-drag or the middle button to pan. Phones start in Hand. On touchscreens, swipe the background to pan, use two fingers to pan and pinch, or choose Select, tap a card and drag it. Starting a pinch cancels a pending drag. Double-click or double-tap a card to open it. With keyboard focus, Space selects and Enter opens. Phones open documents full screen. Keyboard shortcuts for the canvas pause inside forms and the editor.

Use +/− to zoom from 10% to 400%, 0 to reset, 1 to fit all or 2 to fit selected cards. Choose the percentage at the bottom right for the same actions, the background and snapping. Camera and selection stay personal. Group edits save as one operation. Use Ctrl/Cmd + Z to undo or add Shift to redo. The last 100 local canvas changes belong to the current project session in this tab. History includes moves, resizes and connection creation, labeling and removal. It clears on reload. If someone changes the same object, the server rejects stale history and the canvas skips that step. Document content has separate history.

Choose **Rectangle** (R), **Ellipse** (O) or **Text** (T), then click for the default size or drag to draw. Hold Shift for a square or circle. Double-click a tool to keep it active until Escape. Double-click a shape to edit its label. Press Escape or click away to save. Select shapes to change color, fill, stroke, text size, bold and alignment, or press Delete to remove them. Drawings move, resize and undo together with cards. Viewers see them without editing controls. Apply migration 022 first.

If a teammate changes the same text, removes the shape or the connection fails while you type, your text stays open. Choose **Save mine**, **Try again** or **Discard mine**.

Choose **Arrow** (A) and drag between two objects, or drag the blue handle of a selected card or shape. An end attaches to the object under it and follows that object. Drop it on empty canvas to leave it free, or hold Alt/Option to stop it attaching. Select an arrow and drag either end to reconnect or detach it. The toolbar changes color, direction, straight or elbow route, stroke and label. Double-click an arrow to edit its label.

Two objects share one connection, so change its direction instead of adding a second. Lines from earlier versions stay undirected. Deleting a shape removes its arrows, and one undo restores them together. A free arrow end inside a frame moves with that frame, in the same undo step. An arrow with a free end can also be dragged on its own, but does not join a group selection yet.

If the connection drops, the canvas says so, pauses shared changes and catches up when the server answers. A change that fails to save offers **Try again**. The retry checks versions, so it never overwrites newer work or applies a change twice. A save without an answer stops waiting after 15 seconds. One change can include up to 1,000 items.

To delete documents, select them and press Delete, or use the toolbar or right-click menu. DocEnv asks first and also lists any selected drawings. Git documents stay until their file is removed from Git. Choose **Restore** in the message, or open **Trash** in the project menu within 30 days. Undo brings back drawings, not documents. Workspace admins with Edit access can delete a document forever. If a teammate deletes the document you have open, unsaved text stays on screen to copy.

Copy, cut, paste and duplicate work on shapes, text, frames and the arrows between them, never on documents. A copy stays in the browser tab and also pastes into another project. Right-click an item, a connection or empty canvas for its actions, or use a long press on a touch screen. Phones show them in a sheet at the bottom. Apply migration 023 first.

Choose **Frame** (F) and draw a boundary, or select items first and press F to frame them. Type its name and press Enter. Drag the title or border to move the frame with everything inside. Drop an item into a frame to add it and drag it out to remove it. An item belongs to the frame that contains its center. If frames overlap, the top one wins. Frames do not nest. Making a frame smaller releases items left outside, and making it larger adds nothing by itself. Removing a frame keeps its contents, and one undo restores the group. Free arrows do not move with a frame yet. Apply migration 024 first.

Open the document list with the button at the left edge or Ctrl/Cmd + B. Browse by frame or as one flat list, sort by name or date, and filter by document or frame name. Select a document to open it, a frame name to show it, or the target icon to find a document on the canvas. Drag the list's edge to resize it. These choices are kept in this browser for each account and project. In the full-screen editor, the left panel has the same list beside **Outline** and **History**.

Moving, resizing, drawing or placing an item lines it up with the edges and centers of visible items within six screen pixels. Blue guides show the match. Hold Alt/Option to turn this off for one gesture. **Snap to grid** uses 16-unit steps and starts off. Both choices are kept in this browser for each account. Shift with a resize keeps proportions and does not snap.

Documents, shapes and text share one order, with frames and most arrows behind them. Select an item and choose **Arrange**, or press ] and [ for front and back. Add Ctrl/Cmd to pass one overlapping item at a time. New items start on top. A filled shape drawn around other items starts behind them. Apply migration 025 first.

The logo returns to the workspace. The arrow beside the project name opens **Visual link health** and your other projects. **Sign out** is under your initial. The last toolbar button hides the tools.

In full screen, the **Outline** tab lists the current document’s headings and highlights the section you’re reading. Select a heading to jump to it. On narrow screens, **Contents** opens the same outline in a bottom sheet.

Editors can drag cards to place them. Select a line and choose **Remove connection** to unlink two objects without removing them. Teammates viewing the project see saved document cards, titles, positions, and connections update automatically. Card positions sync when you drop them. Pan and zoom control only your own view.

Cards show a short plain-text excerpt from the document body. The excerpt updates automatically after the body saves.

On the canvas, choose **Document** (D) and click where the card should go. It opens as Untitled. With the keyboard, press D and then Enter to place it in the middle. Escape cancels. An empty canvas also shows **Create document**. Titles save automatically after a short pause. If another editor saves a different title first, you can keep the saved title or apply yours. Viewers can open cards. Creating and renaming documents requires Edit access. New project creators receive Edit access.

Open the same card in two Edit sessions and type in both. Body changes merge live and save automatically. Wait for **Saved**, then refresh and reopen the card to check persistence. A teammate using a View invite can follow the edits in read-only mode. Apply migration `009` to an existing local database before testing live editing.

If the connection drops, keep the tab open. DocEnv retries the body automatically. Use **Retry title** for a failed title change. Chrome warns before closing a tab with pending changes. Choosing to leave, reloading anyway or losing the tab can discard the draft.

While retrying or after a rejected save, **Download draft** saves the current writing and Mermaid sources in the document as Markdown on your device. It excludes drawings and image files. A rejected save pauses editing and leaves the server copy intact. Check the downloaded file before closing. For oversized edits, reopen the saved document and copy the missing parts into smaller documents. Markdown file import has its own 256 KiB limit.

Choose **Link** to link selected text or insert a link with a label. You can also update or remove an existing link. Choose **Image** to upload a screenshot or insert an absolute HTTP or HTTPS image URL. Enter alternative text before choosing **Upload image**. You can also paste an image or drag files into the document. Uploaded images appear after the current or targeted block. Still PNG, JPEG and WebP files up to 8 MiB and 25 megapixels are supported.

The participant list shows who has the document open. Click or type in an editable document to share your cursor and selection. Viewers appear in the list and can see editor cursors. Closing the document removes you from the list.

On a project canvas, choose **Search documents** or press **Cmd+K** or **Ctrl+K**. Search matches titles and saved body text, including table cells and code. Use the arrow keys and Enter to open a result. Escape closes search.

**Import Markdown** appends a UTF-8 `.md` or `.markdown` file up to 256 KiB to the shared document body. **Export Markdown** downloads the visible body as a `.md` file named after the card. Both View and Edit sessions can export. The import supports headings, text formatting, nested lists, quotes, code, web and relative links, and images with absolute HTTP or HTTPS URLs. Markdown exports reference uploaded images by their project paths. Readers need access to the original project on the same DocEnv installation to load them. GitHub Flavored Markdown tables support headers, alignment, and inline formatting. Task lists and embedded HTML other than simple underline and line break tags are rejected before import.

Choose **More → Insert table** to add a three-column table with a header. With the cursor inside a cell, **More** lets you add a row below or a column to the right, or remove the current row or column. Removing the final row or column removes the table. Table edits are shared live.

Choose **More → Add diagram** to save Mermaid source or **More → Draw diagram** to draw with Excalidraw. In the pane, **+ → Import Excalidraw** opens an existing .excalidraw file as an editable draft. Files containing embedded images or unsupported elements prompt for a compatible file. Save the drawing, then choose **More → Link diagram** with a sentence selected or the cursor in a paragraph. The full-screen editor shows diagrams beside the text. Narrow screens use **Document** and **Diagrams** tabs. Markdown import puts top-level Mermaid code blocks into the pane. Export includes Mermaid source fences at the end of the Markdown. Passage links and editable Excalidraw drawings stay in DocEnv.

Run `npm run build --prefix apps/web` to check TypeScript and build the browser app.

## Developer permissions

In **Settings → Developer**, choose projects for a token or SSH key. **Git only** allows preview without agent document access. Editors can independently enable **Publish from Git** for all repositories in a selected project. Workspace admins can change project AI access between Disabled, Read only (new projects) and Direct without changing sync. Requires migration 030.
