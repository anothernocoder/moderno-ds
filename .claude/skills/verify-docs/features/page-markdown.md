# Page Markdown actions

Every docs page offers its content as Markdown, for readers and agents: one button copies it and one link opens the raw `.md` twin.

## Sub-features

- `md-copy` copies the page's `.md` twin to the clipboard with "Copy Markdown" ("Copiar Markdown" on `/es/`).
- `md-view` opens `/<locale>/<slug>.md` with the "View .md" link ("Ver .md" on `/es/`).

## How to get to it (user POV)

- Use the page actions under the page title.

## Driving it with docsctl

Preconditions:

- Clipboard permissions are granted (`page.context().grantPermissions(["clipboard-read", "clipboard-write"])`).

- **Copy.** On `/en/button/`, click the button `Copy Markdown`. The clipboard text equals the body of `GET /en/button.md` and contains `# Button`.
- **View.** Click the link `View .md`. The URL ends in `/en/button.md` and the body contains `# Button`.
- Run both with `docsctl drive page-markdown.mjs`.

## Gotchas

- Headless Chromium denies clipboard reads unless permission is granted first.
- `serve-dist.ts` serves `.md` as `text/markdown`, so Chromium may show it as plain text or offer a download. If the body is empty, assert with `page.request.get` instead.
