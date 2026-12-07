---
name: verify-docs
description: Drive the built Moderno docs site (apps/docs, Astro + Svelte islands, en/es) in a real Chromium the way a reader does, and save screenshot + accessibility-tree proof. Use to prove a change to a docs page, a Preview demo, search, the sidebar, the framework selector, theming or any component as it renders on the site, beyond what unit and e2e tests assert.
---

# Verify the Moderno docs site

The user-facing surface of this repo is the docs site in `apps/docs`. Every component, block, screen and flow is shown there in live `<Preview>` islands. You prove a change by building the site, serving `dist/` on a private port, driving it with Playwright, and keeping the artifacts.

Everything goes through one helper, `.claude/skills/verify-docs/bin/docsctl`. Run it from the repo root. In the examples below `docsctl` means that path.

## Launch

```bash
.claude/skills/verify-docs/bin/docsctl build                        # once per source change, ~3-6 min
VERIFY_PORT=4399 .claude/skills/verify-docs/bin/docsctl start
```

- `build` runs `pnpm --filter "@moderno-ui/docs..." build`, the same command as CI. It builds every workspace package the docs need, then props-doc, the registry copy, Tailwind, `astro build` and the Pagefind index. It records the commit in `apps/docs/dist/.verify-rev`. From a fresh clone, run `pnpm install` first.
- `start` serves `apps/docs/dist` with `apps/docs/scripts/serve-dist.ts`, the same server the e2e suite uses. It refuses a port that is already taken. Ready means `/en/pagefind/pagefind.js` answers, because search depends on that index. It prints `ready: http://127.0.0.1:<port>`.
- Default port is `4399`. Never use `4321`: that is the user's `astro dev` preview, which has no search index. For a second run in parallel, use another port such as `VERIFY_PORT=4410`. Each port keeps its own state in `$TMPDIR/verify-docs/<port>/`.
- Why not `astro dev`: search, the hashed assets and the `.md` twins only exist in the build. Proof from dev mode does not match what readers see.

## Doctor

```bash
VERIFY_PORT=4399 .claude/skills/verify-docs/bin/docsctl doctor
```

This check is read-only. It confirms that the pid docsctl started owns the port, and that `/en/button/`, `/es/button/`, the Pagefind bundle and `/en/theme-builder/` all answer. It warns when `dist/` was built at a commit other than `HEAD`, or when `apps/docs/src`, `packages` or `registry` have uncommitted changes. Either warning means you are proving old code: rebuild. Run doctor first whenever something looks wrong.

## Drive

```bash
VERIFY_PORT=4399 .claude/skills/verify-docs/bin/docsctl drive search.mjs            # a mapped journey
VERIFY_PORT=4399 .claude/skills/verify-docs/bin/docsctl drive /abs/path/my-check.mjs  # your own
```

`drive` runs a journey module with `bin/drive.mjs`. That runner uses the Playwright that `apps/docs` pins: desktop Chromium at 1280×900 with reduced motion and a fresh profile, so localStorage starts empty. A journey looks like this:

```js
export default async ({ page, expect, step, snap }) => {
  await step("open the Button page", async () => {
    await page.goto("/en/button/", { waitUntil: "networkidle" });
    await expect(page.locator("h1")).toHaveText("Button");
  });
  await step("main Preview renders", async () => {
    await expect(page.locator(".preview").first()).toBeVisible();
    await snap("button-preview"); // writes button-preview.png + button-preview.aria.yml
  });
};
```

- `page.goto` paths are relative to the instance. Use trailing slashes (`/en/<slug>/`). Pages exist under `/en/` and `/es/`, and the Markdown twin is `/en/<slug>.md`.
- Prefer stable handles the e2e suite already uses: `[data-search-trigger]`, `[data-search-input]`, `[data-search-result]`, `[data-sidebar-filter]`, `[data-sidebar-item]`, `[data-framework-select] .framework-option`, `.preview`, `.preview-source[data-fw='react|vue|solid|svelte']`, `.install-panel--bun`, `[data-theme-toggle]`. Prefer `getByRole` with the page's visible English or Spanish text (`Copy Markdown`, `View .md`). For a new handle, read the component in `apps/docs/src/components/` or `src/islands/` and the matching spec in `apps/docs/tests/e2e/`.
- Write your own journeys in the session scratchpad, not in `journeys/`, unless you are adding a feature to the map.
- The journeys in `journeys/` are listed in `features/README.md`. When you prove a mapped feature, drive every entry point its feature file lists, not just the easiest one.

## Evidence

Every drive writes to `.verify/docs/<run-id>/` at the repo root. That folder is git-ignored. Each step's `snap()` saves a `.png` and an `.aria.yml`. `steps.json` lists every step's label, URL, pass or fail, any detail the step returned (counts, stored values), and every browser console error and page error. A failing step adds `failure.png` and `failure.aria.yml`, and the command exits 1.

Proof standards:

- Go through the reader's path: click the real control, type in the real field, press the real shortcut. Do not call island internals, set localStorage to fake a choice, or reach for test-only hooks.
- Capture the action and the result: a snap before or during the action and one after it, not just the final screen.
- Check side effects as well as pixels. That means localStorage (`moderno-framework`, `moderno-scheme`), the clipboard, the URL after navigation, and a reload to prove persistence.
- For a visual change to a component, snap its docs page in both schemes only if colour is what changed (see CLAUDE.md "Test each fact once"). In every Preview, the component must be centered.
- Treat any console error in `steps.json` as a finding, even when every step passed.
- Report the run folder path with your result.

## Cleanup

```bash
VERIFY_PORT=4399 .claude/skills/verify-docs/bin/docsctl stop
```

`stop` kills only the pids that `start` recorded for that port (the launched process and the listener it spawned), and deletes that port's state folder. It never kills by name and never touches `.verify/docs/`. The proof stays there. Delete old runs by hand when they are no longer needed. `dist/` stays too, because the e2e suite reuses it.

## Gotchas

- The `dist/` in the checkout can be weeks old. Never trust it without `doctor`'s HEAD check.
- `apps/docs/test-results/` is wiped by every `playwright test` run, so evidence never goes there.
- A build failure in a workspace package (a type error in `packages/*`) fails the whole build. Report it. Do not prove against the old `dist/`.
- For the full regression suite, use `cd apps/docs && PORT=4398 npx playwright test`. That proves the facts already encoded in specs. This skill proves the specific change in front of you.
