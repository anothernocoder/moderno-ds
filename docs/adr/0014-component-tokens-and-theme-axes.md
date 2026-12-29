---
status: accepted
---

# Component tokens, radii by role, style axes and palette seeds

Extends the token contract of
[ADR-0002](0002-token-contract-and-design-md.md) and the one-source rule of
[ADR-0008](0008-token-system-one-source-per-concept.md). It settles the pillars
of the scalable themes plan ([`docs/plans/temas-escalables.md`](../plans/temas-escalables.md),
Epic #391) and the plan's four open decisions. Where the two differ, this ADR wins.

## Context

A theme sets one value for each contract slot, and that is not enough to match
a real product:

- **One radius for everything.** `--radius` rounds buttons, inputs, cards and
  dialogs alike, so a brand with pill buttons and 8px cards has to write
  component CSS, which the golden rule forbids.
- **No slot for control height.** 17 component stylesheets repeat the same three
  heights (`--spacing-7`, `--spacing-8`, and the sum of `--spacing-8` and
  `--spacing-2`). Changing them through `--spacing-*` moves every gap too.
- **A test on real designs.** We rebuilt 12 reference designs on the published
  packages, with 11 brand themes. All 11 had to override the Button's height,
  8 its radius and 9 its font weight.

The plan's first sketch declared each default on the component, as in
`[data-scope="field"] { --field-bg: var(--background) }`. That cannot work: a
theme is set on an ancestor, usually `<html>`, and a value declared on the
element always beats an inherited one. In Chrome, a theme asking for a 99px
corner got the component's 4px.

## Decision

1. **A component reads its own tokens, through fallbacks where they are used.**
   It never declares a default.

   ```css
   border-radius: var(--button-radius, var(--radius-control, var(--radius)));
   ```

   With no theme value the chain ends at the slot the component reads today, so
   an existing theme looks the same.

2. **A component's partial announces its tokens** in a `@component-tokens`
   comment, the way it announces `@runtime-vars` today: the name, what it falls
   back to and its role. `pnpm gen` builds the list that `theme-compile`, the
   Theme Builder, the docs and the agent manifest read.

3. **A token must earn its place.** At least two themes need it, and no contract
   slot covers it. A component has at most eight, named by role. A value that
   steps with `size` is one token with a `-sm`, `-md` or `-lg` suffix.

4. **The contract gains seven optional slots.** Each has an `inherits` field in
   `contract.ts` that names what it falls back to.

   | Slot                        | Falls back to                           | Read by                                                                                                          |
   | --------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
   | `--radius-control`          | `--radius`                              | buttons and what acts like one: chip, toggle, segmented control, tabs, toolbar, pagination, menu trigger         |
   | `--radius-field`            | `--radius`                              | what takes a value: field, select, combobox, number, date, pin and tags inputs, editable, color picker           |
   | `--radius-surface`          | `--radius`                              | card, alert, callout, accordion, toast, tooltip, file upload, RadioGroup tiles, and every popover, menu and list |
   | `--radius-overlay`          | `--radius`                              | dialog and drawer                                                                                                |
   | `--control-height-sm/md/lg` | the three heights the components repeat | the 17 components that repeat them                                                                               |

   A slot with `inherits` has **no value in the neutral defaults**. A
   `--radius-control: var(--radius)` in `:root` is resolved there, so a brand
   nested deeper that sets `--radius` would leave its controls on the old corner.
   This is an exception to ADR-0008's rule that the neutral file defines every
   slot. A part inside a rounded parent keeps deriving its corner with `calc()`.

5. **`theme-compile` rejects a name it does not know.** Today it copies any key
   into `theme.css`, so a misspelled token does nothing and nobody notices. It
   also checks the contrast pairs that a component's colour token creates, such
   as text and placeholder on `--field-bg`, in both schemes.

6. **A theme can be written as style axes and palette seeds.** Six axes (`shape`,
   `density`, `surfaces`, `fields`, `emphasis`, `type`) are presets of the slots
   and tokens above. Seeds generate the colour slots. Both live in the theme's
   `tokens.dtcg.json` and `theme-compile` expands them. A value set by hand
   always wins. The seeds depend on the spike in #397; if it fails, only the
   seeds are dropped.

### The four open decisions

1. **Axes resolve at compile time only.** There is no runtime attribute. An app
   that changes density live sets `--control-height-*` itself.
2. **The Theme Builder stays in the docs site.** It already lives there and
   reads the contract.
3. **`theme-moderno` stays written by hand.** It is the proof that nothing
   changed, so it must not depend on the generator under test.
4. **Axis names are experimental at first.** They become stable API once three
   real themes use them. Slots and component tokens are stable from the release
   that ships them.

### Rejected: a fifth radius, `--radius-group`

The plan had one for RadioGroup tiles and grouped settings. None of the 11
themes needed it. A slot is easy to add later and hard to remove.

### Rejected: tokens for gradients, blur, charts and one-off sizes

The first tokens could replace at most a third of the values those themes
overrode (168 of 519). Most of the rest is chart marks, gradients, layout and
sizes used once. Gradients and blur belong in a theme's `@layer brand`. Charts
need options of their own. More tokens would not fix these, only make the list
harder to learn.

## Consequences

- **Order.** The regression check (#394) lands before any component changes.
  Then the slots (#393), Button and Field (#395), Card and Badge, and the
  Blocks.
- **#393 and #395 change.** #393 asks for five radii that default to
  `var(--radius)` in the neutral file; it becomes four radii and three heights
  with `inherits`. #395 describes defaults declared on the component; it uses
  fallbacks.
- **The first tokens:**
  - Button: radius, height, padding, text size, weight, shadow.
  - Field: height, padding, background, border.
  - Card: radius, padding, border, shadow, gap.
  - Badge: height, padding, text size, weight.
- **Blocks need work too.** `rounded-lg` reads `--radius`, so the preset gets
  `rounded-control`, `rounded-field`, `rounded-surface` and `rounded-overlay`,
  and the React Blocks move to them.
- **The frozen frameworks get the tokens for free**, because all four share one
  stylesheet. Their Blocks keep reading `--radius` (ADR-0013).
- **`CONTRACT.md` changes with the code, not here.** "Every component may
  reference only contract slots" becomes "contract slots and its own announced
  tokens" in the PR that adds the first one, together with
  `components-css.tokens.test.ts`, which enforces it.
- **Evidence so far.** A prototype on copies of seven component stylesheets
  changed no computed value under the neutral, moderno and contrast themes, in
  both schemes, with the theme on `<html>` and nested. It did not cover hover,
  focus or error states, nor the other components.
