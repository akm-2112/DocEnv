---
title: Project canvas
description: "Arrange a project’s documents on one shared canvas and connect the ones that belong together."
group: Workspace
order: 7
---

## Add and open documents

Choose **Document**, then click where the card should go. The new document opens so you can start writing. Double-click a card to open it. You need Edit access to create, move or connect documents.

## Arrange the cards

Put the overview where a new teammate will look first, then place related guides around it. Everyone in the project sees the new layout when you finish a move.

- **Move** a card by dragging it. Hold Shift to keep it on a straight line.
- **Line items up** by dragging near another item. Blue guides show when edges or centers match. Hold Alt to move freely.
- **Resize** a selected card by dragging a corner. Hold Shift to keep its proportions.
- **Select several cards** by dragging a box around them, or Shift-click each one. Drag any selected card to move the group.

Use the **Undo** and **Redo** buttons to step through your own moves, resizes and connection changes. This history clears when you reload the page. If a teammate has changed the same card, DocEnv skips that step to protect their work.

## Draw shapes and text

Choose **Rectangle**, **Ellipse** or **Text**, then click the canvas or drag to set the size. Hold Shift for a square or a circle.

Double-click a shape to add a label. Press Escape or click away to save it. A shape grows taller to fit its label. Select a shape to change its color, fill, line, text size and alignment, or press Delete to remove it.

When items overlap, select one and choose **Arrange** to bring it forward or send it back. A filled shape drawn around other items starts behind them.

If a teammate changes the same text while you type, DocEnv keeps your version open so you can save or discard it.

## Copy and duplicate

Select shapes, text or a frame, then choose **Duplicate** from the right-click menu. Arrows between the selected items are copied too. You can also copy here and paste into another project in the same browser tab.

Documents are never copied, so each one keeps a single source. Duplicating a frame copies its shapes and leaves its documents where they are.

## Delete and restore documents

Select one or more documents, then press Delete or choose **Move to Trash** from the right-click menu. DocEnv asks before moving them. If you also selected shapes, those are removed too, and **Undo** brings them back.

To get a document back, choose **Restore** in the message, or open the project menu and choose **Trash**. It returns to the same place with the same link, history and connections. Trash keeps documents for 30 days, then deletes them forever. A workspace admin with Edit access can delete one sooner.

A document from Git stays until its file is removed from Git.

## Open the actions menu

Right-click an item, an arrow or empty canvas to see what you can do there. On a phone or tablet, press and hold. On empty canvas you can add a document, paste, select everything or change the background.

## If the connection drops

DocEnv shows **Connection lost** and pauses changes to the canvas until it reconnects. If a change didn’t save, choose **Try again**. DocEnv checks first, so a retry never replaces a teammate’s newer work.

## Move around

Choose **Hand** to drag the canvas, or hold Space while you drag. Choose **Fit to view** to see every card again. Choose the zoom percentage to change the background, or to turn on **Snap to grid**. These settings, your zoom and your position are personal.

On a phone or tablet, swipe the background to move and pinch to zoom. To move a card, choose **Select**, tap the card, then drag it. Double-tap a card to open it.

## Connect with arrows

1. Choose **Arrow**, then drag from one document or shape to another. You can also drag the blue handle of a selected item.
1. Choose **Add label** to explain the relationship, such as “calls” or “read this first”.
1. Use the toolbar to change the direction, color and line, or switch to a route with corners.

An arrow follows the items it connects when they move. Drag either end to connect it somewhere else, or drop it on empty canvas to leave that end free. Two items share one connection, so change its direction instead of drawing a second one.

To disconnect two items, select the arrow and choose **Remove connection**. Both items stay in the project. Deleting a shape also removes its arrows, and **Undo** brings them back together.

## Group with frames

A frame draws a named boundary around related items, such as every guide for your backend.

1. Choose **Frame**, then drag around the items. You can also select the items first and choose **Frame selection**.
1. Type a name and press Enter.

Drag the title or border to move the frame with everything inside. Drop an item into a frame to add it, or drag it out to remove it. An item belongs to the frame when its center is inside.

Removing a frame keeps its documents and shapes. Frames only organize the canvas. They don’t change who can open a document. A free arrow end inside the frame moves with it.

## Browse the document list

Choose **Show documents** at the left edge to list the project’s documents. Group them by frame or see one flat list, then sort by name or date. Type in **Filter** to match document and frame names.

Select a document to open it, or a frame name to see it on the canvas. The target icon shows where a document sits. In the full-screen editor, open the left panel and choose **Documents** to switch without going back.

## Use the keyboard

Press **?** on the canvas to see every shortcut. On a Mac, use Command for Ctrl and Option for Alt.

| Action | Keys |
| --- | --- |
| Select or Hand | V or H |
| Place a document | D |
| Rectangle, ellipse, text or arrow | R, O, T or A |
| Frame, or frame the selection | F |
| Show or hide the document list | Ctrl + B |
| Select everything | Ctrl + A |
| Copy, cut or paste shapes | Ctrl + C, X or V |
| Duplicate shapes | Ctrl + D |
| Delete the selection | Delete |
| Bring to front or send to back | ] or [ |
| One step forward or backward | Ctrl + ] or Ctrl + [ |
| Move the selection | Arrow keys |
| Resize the selection | Alt + arrow keys |
| Fit all or fit selected | 1 or 2 |
| Undo or redo | Ctrl + Z or Ctrl + Shift + Z |

## Find a document

Choose **Search documents** to look through titles and text in the current project. Search matches the exact words you type, so try a shorter phrase if nothing appears.

[Explore the sample checkout project →](https://docenv.vercel.app/#canvas-tour)
