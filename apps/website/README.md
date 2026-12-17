# Public website

The approved Made By Us website, as a static page. Design, sections and behaviour are unchanged from the approved preview.

Only additions: `data-cms="..."` markers on editable text, plus description/Open Graph meta tags. Nothing changes until `npm run website:build` is run with a published `content.json` (see `docs/ARCHITECTURE.md`).

Note: it loads Motion and Google Fonts from CDNs; the contact form is not connected to a backend yet.
