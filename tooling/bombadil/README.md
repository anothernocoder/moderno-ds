# Bombadil property-based UI testing

Runs [Bombadil](https://antithesishq.github.io/bombadil/) (`@antithesishq/bombadil@0.8.1`) against built docs pages to explore keyboard, pointer, and navigation interactions and check temporal invariants.

## Run locally

```bash
pnpm bombadil:sortable-list
```

This builds `apps/docs` if `apps/docs/dist/en/sortable-list/index.html` is missing, serves `apps/docs/dist` on `http://127.0.0.1:4321`, and runs `bombadil browser test` for 3 minutes confined to `/en/sortable-list/*`. Exit codes: `0` pass, `2` property violation, `1` error.

Override flags after `--` (or `BOMBADIL_TIME_LIMIT`, `BOMBADIL_OUTPUT_PATH`, `PORT`):

```bash
pnpm bombadil:sortable-list -- --time-limit=30s
pnpm bombadil:sortable-list -- --headed
```

Traces are written to `test-results/bombadil/<slug>.bin` (gitignored).

## Inspect a trace

Open the interactive viewer:

```bash
pnpm exec bombadil browser inspect test-results/bombadil/sortable-list.bin
```

Or dump states in the terminal:

```bash
pnpm exec bombadil trace --json test-results/bombadil/sortable-list.bin
```

## Reproduce a trace

Best-effort replay (not guaranteed to succeed if timing or DOM layout diverges):

```bash
pnpm bombadil:sortable-list -- --reproduce test-results/bombadil/sortable-list.bin
```

## Turn a violation into a regression test

1. Open the trace with `bombadil browser inspect` (or `bombadil trace`) and find the violating state and the actions right before it.
2. Translate that sequence (e.g. `PICK_UP`, `MOVE.*`, `DROP`, `CANCEL`, `POINTER.*`, `BLUR`) into a deterministic test in `packages/core/test/machines/sortable-list.test.ts` using `runMachine` and `mount`.
3. Verify the test fails before the fix and passes after (`pnpm test packages/core/test/machines/sortable-list.test.ts`).
