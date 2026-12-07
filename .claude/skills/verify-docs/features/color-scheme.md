# Color scheme

Readers switch the docs and every Preview between light and dark with the header toggle. The choice is remembered.

## Sub-features

- `scheme-toggle` makes a click toggle the `dark` class on `<html>` and recolor the page.
- `scheme-persist` stores the choice in localStorage `moderno-scheme` and applies it on reload, before paint.
- `scheme-system` follows the OS `prefers-color-scheme` when nothing is stored.

## How to get to it (user POV)

- Click the sun/moon button in the header (`[data-theme-toggle]`, labelled `Light / Dark`).

## Driving it with docsctl

Preconditions:

- Emulate `colorScheme: "light"` before the first `goto`, so the starting state is known.

- **Light.** On `/en/button/`, `<html>` has no `dark` class. Record `getComputedStyle(document.body).backgroundColor`.
- **Toggle.** Click `[data-theme-toggle]`. `<html>` has class `dark`, and the body background differs from the light value.
- **Persist.** Reload. `<html>` still has `dark`, and localStorage `moderno-scheme` is `dark`.
- Run all of the above with `docsctl drive color-scheme.mjs`.

## Gotchas

- Dark mode may change colours only (`packages/css/test/dark-geometry.test.ts`). If a dark snap shows a layout shift, that is a bug.
- With `colorScheme: "dark"` emulated and nothing stored, the page starts dark. Set the scheme explicitly.
