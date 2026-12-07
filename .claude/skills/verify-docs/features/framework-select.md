# Framework selector

Readers choose React, Vue, Solid or Svelte once per page. Every Preview's source panel and the Install command switch to that framework, and the choice carries over to other pages.

## Sub-features

- `fw-default` selects React on a fresh profile.
- `fw-switch` switches the main Preview's source panel and the bun/pnpm/npm Install command together.
- `fw-all-previews` applies the choice to every Preview on the page, including the Examples.
- `fw-persist` keeps the choice across a full page load, from localStorage `moderno-framework`.
- `fw-locale` renders the same control in `/es/`.

## How to get to it (user POV)

- Click a framework option in the selector near the top of any component, block or screen page (`[data-framework-select] .framework-option`, radios named `React`, `Vue`, `Solid`, `Svelte`).

## Driving it with docsctl

Preconditions:

- Fresh profile (drive gives you one), so the default is React.

- **Default.** On `/en/button/`, the radio `React` is checked and `.preview-source[data-fw='react']` is visible in the first `.preview`.
- **Switch.** Click the `Vue` option. The first Preview shows `[data-fw='vue']` and hides `react`. `.install-panel--bun [data-fw='vue']` contains `@moderno-ui/vue`. localStorage `moderno-framework` is `vue`.
- **Persist.** Do a full `page.goto("/en/alert-list/")`. The radio `Vue` is checked, and every `.preview` on the page shows its `vue` source.
- Run all of the above with `docsctl drive framework-select.mjs`.

## Gotchas

- Use a full `goto` to prove persistence. A client-side transition would only prove in-memory state.
- Some block pages may not offer all four frameworks. If a source panel is missing, check the registry item, not the selector.
