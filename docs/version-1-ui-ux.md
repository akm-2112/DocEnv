# DocEnv UI and UX decisions

For the 0.1 beta, [the project canvas design](project-canvas.md) supersedes conflicting choices below on tools, placement, gestures, connections, styling and explorer navigation.

Agreed design direction as of 2026-12-07. Use this as the reference for the UI polish pass. The [decision log](decisions.md) and [Version 1 plan](version-1-technical-proposal.md) cover product scope and release work.

## Appearance

- Put the theme switcher in the top bar on the workspace home and project canvas. Offer **Light**, **Dark**, and **System**, with System as the default. Apply changes immediately throughout DocEnv and remember the preference in the browser.
- Show a sun for Light, a moon for Dark, and a monitor for System. Opening the button shows all three choices and marks the current preference with a checkmark.
- Use pure white (`#fff`) for the Light canvas and pure black (`#000`) for the Dark canvas. Default to a faint 32px square grid. Offer Grid, Dots and None beside zoom. Save the choice per user in this browser across projects. Texture spacing, position, and opacity stay fixed in the viewport while cards and connections pan or zoom. Use white cards with fine borders in Light mode and slightly lighter surfaces in Dark mode.
- Use one accent for interactive states such as selection, connection handles, and active lines. Pair it with outlines or other visible cues. Prefer recognizable icons for compact controls, with accessible names and tooltips on hover or keyboard focus. Use icons for zoom, fit, full screen, and connection actions. Keep **Create document** labeled.

## Workspace home

- Open **Projects** by default. Place **Global documents** alongside Projects in the workspace navigation when that feature ships. It will house shared resources such as the company handbook and guides.
- Show projects in a grid. Each card has a miniature of its canvas with dots, document shapes, and straight lines. The project name sits below the miniature. An empty project shows only the dotted grid.
- Clicking a project card opens its canvas. Admins manage invitations from the card’s menu and start a new project from **Create project** in the top bar.
- **Create project** opens a small dialog with one project-name field. Creating the project takes the user directly to its blank canvas.

## Project canvas

- Fit the board on the first visit to an existing project. Restore the person’s own pan and zoom on return. Keep **Fit to view** available whenever they want the overview again.
- Start a new project with one **Create document** button centered on the empty board. Creating the first document puts an **Untitled** card at the center and zooms into it. The creation button then moves to the top bar.
- Place later cards automatically in the nearest available space in the current view, then zoom into the new document. If the view is full, place the card in the nearest free space outside the view and pan to it before opening. The card remains at its assigned position after closing and can be moved afterward.
- Keep the bottom-right zoom dock visible, including while a document is open in the canvas. It includes **Zoom out**, the zoom percentage, **Zoom in**, and **Fit to view**.
- A card shows a small document icon, title, and up to two lines of preview. A restricted card shows its title and lock icon. Single-click selects a card and reveals its connection handle for editors. Double-click or keyboard **Enter** opens it. **Escape** clears selection.

### Connections

- Use thin straight lines in a muted color. Drag from the selected card’s handle to see a live line following the pointer. Highlight an eligible target and attach the line to its nearest edge. Dropping on the background cancels the connection.
- Selecting a line highlights it in the accent color. Show a tag icon for **Add label** or the existing label text, plus a trash icon for **Remove connection**, beside the line near its midpoint. Removing the line keeps both document cards.
- Labels are optional shared free text, such as “depends on” or “explains.” Editors can click a label to rename it. Clearing its text removes the label and keeps the line.
- **Show a label only when its line or either connected card is selected.** Clearing the selection hides the label. Zoom level does not determine label visibility.

## Opening and reading a document

- Use a pronounced zoom from the card into the editor. On desktop, the editor spans roughly 60% of the window so the board and nearby cards stay visible. The **Close document** icon reverses the motion toward the card. Use a short fade when reduced motion is enabled.
- Use an 800 ms opening zoom, a 350 ms closing zoom, and a 250 ms transition in either direction for full screen.
- While the editor is open, dragging the visible board pans it and clicking the background closes it. Card moves and connection edits resume after closing the editor. Preserve any pan the reader made while the document was open.
- The **Full screen** icon expands the same editor and keeps the reading position. It changes to an **Exit full screen** icon that returns to the editor with the canvas visible around it.
- On phones, opening a document zooms from the card into a full-screen editor by default. **Close document** returns directly to the same canvas view. Use **Contents** to open the document outline.
- In desktop full screen, place **On this page** on the left, the document in the center, and Diagrams on the right. Drag the dividers to resize each side pane or use the arrow keys when a divider has focus. The browser remembers the widths. The header icons toggle the side panes. Generate it from the current document’s headings, indent subheadings, highlight the section being read, and let people jump to a heading. On smaller screens, **Contents** opens the outline in a bottom sheet with the current heading highlighted. Choosing a heading closes the sheet and scrolls to that section.

## Editor controls

- Keep the title in the editor header beside the full-screen icon. On phones, show it alongside the navigation controls. The main formatting tools are visible by default and fold into a slim row on demand.
- Keep Undo, Redo, Heading, Text style, Lists, and Link in the main toolbar. Heading opens a dropdown for Paragraph and Heading 1–6. Group Bold and Italic under Text style and group Bulleted list and Numbered list under Lists. Undo and Redo affect the current editor’s own document-body changes. Keep Image and Code block in the toolbar when it has enough room and offer them under **More** when the editor is narrow or the toolbar is collapsed. Use compact, recognizable icons without persistent text labels. Give each control an accessible name, show its tooltip on hover or keyboard focus, and keep the click and tap area comfortable.
- Put standalone tools such as Inline code and Block quote in the three-dot **More** menu at the end of the toolbar. Markdown import and export also live there. Editors can import and export Markdown. Viewers can export.
- Keep the toolbar sticky as the document scrolls. On desktop, center a translucent glass pill at approximately three-quarters of the editor’s width, with readable contrast in both themes.
- On phones, keep the glass pill in one horizontally scrollable row. **Collapse** and **More** stay visible while the formatting tools scroll.
- Keep collaborator avatars and **Saved** or **Saving…** in the editor header, including when the toolbar is collapsed. Show a collaborator’s name on avatar hover or keyboard focus. Live cursors still show names in the document.

## Document diagrams

- Keep the project canvas unchanged. Open the Diagrams pane automatically when a document has a linked passage on wider screens. On narrow screens, start with **Document** and use the tabs or a passage marker to switch. Render diagram previews as vectors and keep small diagrams at their natural size in the list.
- Use **More → Add diagram** to add Mermaid source to the current document. Preserve editable source and render previews in the diagram pane. Use **More → Link diagram** with a selected sentence or the cursor in a paragraph.
- Clicking a passage marker opens its diagram. List each linked diagram once in first-reference order, then show the unlinked diagrams. **Follow reading** tracks linked passages while scrolling and pauses when the reader browses the diagrams manually. Select **Paused** to resume. Highlight the active diagram. **Jump to passage** returns to its active reference or its first link and opens the Document tab on phones.
- Select a preview to zoom and pan in fullscreen. Editors can use the diagram’s **More** button to unlink one passage or delete the diagram and its links. Both actions require confirmation and keep document text intact.
- Drawing fills the document body with Save and Cancel above the drawing surface. Both actions restore the reading view and bring the edited drawing into view. Canceling a new drawing preserves the previous list position.
- Use **More → Draw diagram** to create or edit a drawing with Excalidraw in the same pane. Save the drawing before linking it to a passage. Mermaid and drawings share reading order and passage links. The **+** menu offers **Add Mermaid**, **Draw diagram**, and **Import Excalidraw**. Imported .excalidraw drawings open as editable drafts. This first import supports shapes, arrows, text, and strokes.
