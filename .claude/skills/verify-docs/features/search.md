# Search

Readers open a search dialog from any docs page. It queries the locale's Pagefind index, groups the results by page and moves between them with the keyboard.

## Sub-features

- `search-open` opens from the header button or Ctrl/⌘+K, with the input focused and an empty state.
- `search-results` shows results grouped by page title, with the first result selected.
- `search-keys` uses ArrowDown/ArrowUp to move the selection and Enter to follow it.
- `search-none` shows an explicit no-results state.
- `search-close` closes on Escape (a typed query takes two presses: the first clears it) or on a backdrop click. Focus goes back to the trigger.
- `search-locale` keeps `/es/` pages on the Spanish bundle and Spanish placeholder.

## How to get to it (user POV)

- Click the search button in the header (`[data-search-trigger]`).
- Press Ctrl+K (⌘K on macOS) anywhere on a page.

## Driving it with docsctl

Preconditions:

- The build includes `dist/en/pagefind` and `dist/es/pagefind` (`docsctl start` refuses to run without the en one).
- `checkbox` is a built page in both locales.

- **Open by shortcut.** Click the `h1` so focus is on the page, then press `Control+k`. `[data-search-dialog]` is visible, `[data-search-input]` is focused, and `[data-search-empty]` is visible.
- **Open by button.** Click `[data-search-trigger]`. The dialog opens. Escape hides it, and the trigger is focused again.
- **Query.** Fill the input with `Checkbox`. At least one `[data-search-result]` appears. The first `.search-group-title` reads `Checkbox`, and the first result has `aria-selected="true"`.
- **Follow.** Press Enter. The URL becomes `/en/checkbox/` and the `h1` reads `Checkbox`.
- **No results.** Fill the input with `zzz-nothing-matches-zzz`. `[data-search-no-results]` is visible and there are 0 results.
- **Spanish.** On `/es/button/` the placeholder is `Buscar en la documentación…`, and the first result's href ends in `/es/checkbox/`.
- Run all of the above with `docsctl drive search.mjs`.

## Gotchas

- Without the Pagefind bundle, search does nothing and shows no error. This happens on `astro dev` (port 4321) or with a build that skipped `pnpm run index`.
- Typing is debounced, so poll for the result count. Never read it once right after `fill`.
- A backdrop click must land outside the dialog box. The bottom-left corner, `(5, 595)`, is safe at 1280×900.
- The input is `type="search"`. With a query typed, the first Escape only clears the field, and a second Escape closes the dialog. Escape on an empty field closes it at once.
