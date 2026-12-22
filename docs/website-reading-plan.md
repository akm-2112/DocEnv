# DocEnv website reading plan

The website has two areas, Home and Docs. Keep one current documentation set and display the product version in the header. No version picker or parallel release folders. The roadmap belongs in ROADMAP.md.

## Implementation order

1. **Reading foundation.** Move existing user guides to repository Markdown. Generate individual static URLs, grouped navigation, an expanded outline for the current guide, shareable headings and previous/next links. Include desktop focus mode, a mobile navigation drawer, theme support and compatibility with existing topic links. Keep topic search usable throughout the migration.
2. **Contextual diagrams.** Start with the payment flow. Connect each Mermaid fence to the preceding explanatory paragraph. Show one diagram at a time in a resizable right panel on desktop and inline on mobile. Allow switching either way. Follow reading until manual navigation or pinning pauses it. Include resume, passage highlighting, fullscreen, zoom and pan. Preserve user panel choices. Verify a guide with no diagrams and one with multiple diagrams.
3. **Examples and callouts.** Add theme-aware syntax highlighting, subtle blueprint details, copy controls, terminal command extraction, optional line highlights, wrapping and fullscreen. Add language tabs only for verified equivalents. Test copy output and keyboard controls.
4. **Search.** Evaluate Pagefind against the generated pages. Provide a centered keyboard-accessible search dialog on Home and Docs, ranked title, heading, code and passage matches, local recents and direct jumps to results.
5. **Reading polish and release checks.** Add resizable navigation, panel width and reading-position persistence. Explicit heading links take priority over saved positions. Check narrow screens, long guides, dark mode, reduced motion, accessibility, load cost and internal links. Verify instructions against a clean installation before publishing them.

## Authoring and publication

Keep public guides in documentation/ and internal decisions in docs/. Each Markdown file has a unique filename, title, description, group and numeric order. The filename defines its URL independent of its group. Use second-level headings and nest subsections below them. Keep ordinary guides portable. Reserve MDX for exceptional interactive content if needed.

The static site builds from reviewed repository content. Later, test repository sync into DocEnv. Publishing explicitly selected workspace revisions to a public website is a separate future feature. Never include private workspace data in the site build.
