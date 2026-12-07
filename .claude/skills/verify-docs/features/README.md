# Moderno docs verification map

This folder is the source for verifying what a reader can do on the docs site. Read this index first, then use the matching feature file as the recipe. Each feature has a ready-made journey in `../journeys/`.

## Baseline preconditions

- `docsctl doctor` passes on your port, and `dist/` is built at `HEAD`.
- Each drive starts with a fresh browser profile: empty localStorage, light scheme unless the journey sets one, 1280×900.
- Never drive port 4321 or any instance that `docsctl start` did not start in this run.

## Driving conventions

- Use the `data-*` handles and role names listed in `../SKILL.md`. Use coordinates only for backdrop clicks.
- Visit pages with `waitUntil: "networkidle"`, so islands have hydrated.
- English strings live under `en` in `apps/docs/src/i18n/ui.ts`, Spanish under `es`. Assert the locale you are driving.
- Keep page text and flags exactly as written.

## Proof and skip reporting

- Each proof includes `steps.json` and at least one `snap` after the action.
- A persistence claim needs a reload or a full navigation, not just in-memory state.
- If an entry point cannot be reached, report the step and the precondition that was missing. Never count a different path as proof of the skipped one.

## Feature entry contract

Each file has an H1, one paragraph, then four H2s in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with docsctl`, `Gotchas`.

## Features

- [Search](./search.md): ⌘K / Ctrl+K dialog over Pagefind, results, keyboard navigation, no-results state, per-locale index. Journey `search.mjs`.
- [Framework selector](./framework-select.md): one choice switches every Preview's source and the Install command, and persists. Journey `framework-select.mjs`.
- [Sidebar filter](./sidebar-filter.md): narrows the navigation, ignores case and diacritics, `/` and Escape shortcuts. Journey `sidebar-filter.mjs`.
- [Color scheme](./color-scheme.md): light/dark toggle in the header, remembered across reloads. Journey `color-scheme.mjs`.
- [Page Markdown actions](./page-markdown.md): Copy Markdown and View .md on every docs page. Journey `page-markdown.mjs`.

Not mapped yet: Theme Builder (`/en/theme-builder/`), live component Previews per page (the `.preview` panels and their demo tabs), and `llms.txt`. Add one file and one journey per feature when you first prove them.
