# DocEnv website

Use Node 22.24.0 (see .nvmrc). From this directory, run:

```sh
npm ci
npm run dev
```

Open [the local site](http://127.0.0.1:4321/). No API or database is required.

Astro builds static pages from src/pages. Layout.astro owns the shared navigation
and footer. The Docs reader generates a static route per guide. React handles
the canvas and linked diagram demo.

Run `npm run check` and `npm run build` before review. Use `npm run preview`
to serve the generated dist directory after stopping the development server.

Home and Docs are the two website areas. The roadmap lives in the repository
root at ROADMAP.md. The GitHub and roadmap links need a public repository, so
publish the site after the repository.

## Writing a guide

Add a Markdown file under the repository's documentation/ directory. Give it a unique
filename, a title, description, group and numeric order in YAML frontmatter. The reader
supplies the title, so start with a second-level heading. Link to other
guides by file, such as ../developers/git-sync.md, and to the home page by its full
address, so both also work on GitHub. The build turns them into site paths. The
overview file start.md maps to /docs/. Change the address in src/project.ts and in
documentation/ if the site moves.

Only put material intended for publication in documentation/. The site builds a local
search index from these files. Internal project decisions stay in docs/. See the
[reading plan](../../docs/website-reading-plan.md) for the remaining stages.

## Screenshots

Keep pictures in documentation/images and link them with a relative path, such as
`![What it shows](../images/canvas.webp)`, so they also work on GitHub. Take them from
a made-up workspace at 1200 × 675, save WebP at 1600 pixels wide and describe the
picture in the brackets. The landing page uses canvas.webp and canvas-dark.webp, so
replace both together.

## Contextual diagrams

Use a fenced mermaid flowchart immediately after the paragraph it explains.
Give each flow a descriptive heading. See documentation/workspace/diagrams.md
for the approval and retry examples. The static build uses beautiful-mermaid to
render SVG images and keeps the source inside a disclosure. Check the rendered
output before publishing, as this renderer supports a subset of Mermaid syntax.

Desktop opens a resizable panel. Phones start inline and use a bottom panel when
explicitly switched. The reader remembers the two choices separately on the device.
Use the pin or arrows to pause following and Resume following to rejoin the text.

## Code and callouts

Use a language fence such as `json` or `mermaid` for copyable source. For
shell examples, use `bash` without prompts. The reader draws the prompt and
copies the complete script. Use `console` for a transcript with output. Start
each single-line command with `$ `. Only those lines are copied, without the
prompt. Use a script fence for commands continued over multiple lines.

Start a Markdown quote with a marker on its own line. Supported markers are
`[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` and `[!DANGER]`.

```markdown
> [!TIP]
> Preview the changes with `docenv sync --dry-run`.
```

## Searching Docs

Use the header or Cmd/Ctrl + K. The browser loads /docs/topics.json on first
open and ranks titles, headings, code and prose locally. The same build-time
pass adds fragment IDs to the rendered Markdown and creates the index.
Use heading URLs for durable links. Passage numbers can shift as a section
is edited. Only the four most recent destination paths are kept in local
storage. Clear recent removes them. Search terms are never sent to a server.

For this small guide collection the JSON endpoint works in both development
and static builds. Revisit Pagefind if index size or ranking latency grows.

## Reading preferences

Drag either divider, or focus it and use Left / Right for 24px steps and
Home / End for the limits. Double-click to return to the responsive default.
Desktop navigation visibility, focus mode and widths are saved locally.
Phones use a closed drawer on entry and keep the desktop preferences intact.

The reader remembers a passage ID and offset per guide, with the scroll offset
as a fallback. Heading links, search destinations and browser history take
priority. Reduced motion disables the entrance and smooth scroll animations.
