# Sidebar filter

Readers type in the filter above the sidebar to narrow the navigation to matching pages. Groups with no matches collapse.

## Sub-features

- `filter-narrow` hides non-matching rows and collapses empty groups.
- `filter-fold` matches regardless of case (`AREA` finds `Area Chart`) and diacritics (`boton` finds `Botón` on `/es/`).
- `filter-empty` shows a "no matches" row (`[data-sidebar-empty]`).
- `filter-keys` focuses the filter with `/` from the page, and clears and restores it with Escape.

## How to get to it (user POV)

- Click the "Filter pages…" field at the top of the sidebar (`[data-sidebar-filter]`).
- Press `/` while focus is on the page.

## Driving it with docsctl

Preconditions:

- The build includes the chart pages: Line, Area, Bar, Scatter, Donut and Spark Chart.

- **Focus.** Click the `h1`, press `/`. `[data-sidebar-filter]` is focused.
- **Narrow.** Type `chart`. Every visible `[data-sidebar-item]` contains "chart", and fewer rows show than before.
- **Clear.** Press Escape. The filter is empty and the full row count is back.
- **No matches.** Type `zzz-nothing-matches-zzz` (not in the journey yet). `[data-sidebar-empty]` is visible.
- Run the focus, narrow and clear steps with `docsctl drive sidebar-filter.mjs`.

## Gotchas

- Pressing `/` while a text field has focus types a slash. Click outside fields first.
- Rows are hidden with the `hidden` attribute. Count rows where `!li.hidden`, not all `li`.
