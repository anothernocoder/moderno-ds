---
status: accepted
---

# React first; Vue, Svelte and Solid are frozen

Narrows the brief's first hard requirement ("same look and same behavior
across all frameworks") to what already ships. Behaviour still comes from Ark UI
([ADR-0010](0010-zag-machines-in-core-for-behaviour-ark-lacks.md)): only the
number of bindings changes.

## Context

Every component is written four times. At the time of this ADR, Vue, Svelte and
Solid were more than half of the lines in `packages/` and `registry/`, and Epic M
(#368) would have added 16 more components and blocks in four frameworks each.

One person maintains this repo. Agents make a port cheap to write, but each one
still has to be reviewed, tested and kept up to date. Agents also reach for React
by default, and React runs in the browser, Electron and Tauri. There is no sign
yet that anyone uses the other three packages.

## Decision

1. **New work ships in React only.** That covers primitives, charts, blocks,
   screens, flows, docs examples, and new props or variants.
2. **Vue, Svelte and Solid are frozen, not removed.** They stay published and
   tested. They change only for a critical fix: a security problem, a crash, an
   accessibility failure, or a change in `core` that would break them.
3. **A check enforces it, not this text.** `pnpm check:react-first` runs in
   `pnpm agent:verify`, in pre-commit and in CI:
   - A **new file** in a frozen framework always fails. No label allows it.
   - An **edit** fails in CI unless the PR has the `frozen-fix` label. Only the
     maintainer adds that label.
   - New tests in the frozen packages are allowed, because a fix needs them.
4. **This wins over an issue.** A ticket that asks for all four frameworks is
   delivered in React.
5. **`core`, `css`, `charts-core` and the themes stay framework-free.** Do not
   move logic from `core` into `packages/react`. It is what keeps this decision
   reversible.

The docs chrome (`apps/docs/src/islands/`) is not frozen. It is an app written in
Svelte, not a binding.

### Rejected: drop Ark

Ark already is the React implementation, through `@ark-ui/react`. Replacing it
would mean rewriting every component and the stylesheet that keys on its
`data-scope` / `data-part`, for the same behaviour.

### Rejected: delete the three packages

It saves little more than freezing does, and it cannot be undone for whoever
installed them.

## Consequences

- Each framework's agent manifest lists only what its package exports, so the
  MCP never offers a React-only component to a Vue app.
- The docs mount Svelte and React islands. A React-only preview mounts its
  `react.tsx` with `client:visible`. A page that also has Svelte demos loads both
  runtimes until all its demos move to React.
- Review this in June 2027. If someone has asked for a frozen framework, unfreeze
  it by removing it from `FROZEN_FRAMEWORKS`
  (`tooling/ci-guards/src/react-first.ts`) in a PR that updates this ADR. If
  nobody has, deprecate the packages.
