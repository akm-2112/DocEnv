# Canvas and document collaboration prototype

This local prototype tests the shared canvas and live editing workflow. It uses a single project, a visual editor, and a shared WebSocket connection. Document and canvas changes are saved in `.data/canvas.yjs` by default. Set `DOCENV_DATA_DIR` to use a separate data folder.

Run from the repository root with Node.js 22:

```sh
npm ci --prefix prototype
npm run dev --prefix prototype
```

Open the printed local URL in two browser sessions. Append `?name=Alex` and `?name=Maya` to label the two sessions. These are demo names.

1. Create two documents and give each a title. The cards appear in both sessions.
2. Move a card and drag from its connection handle to another card. Both sessions see the layout change. Try zooming in one session to see how the two views operate independently.
3. Double-click the same card in both sessions. Type in each editor and check for live edits, named cursors, and presence. Use **Zoom out** to return to the canvas or **Full screen** to expand the editor.
4. Reload to verify that the edits, card positions, and connection persist.

This is a local trial with demo identities and a single project. Product sign-in, access controls, Markdown import/export, and the rest of Version 1 are separate implementation work. The dev server binds to loopback and requires no hosted services.
