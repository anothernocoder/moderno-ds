---
name: verify-cli-consumer-edits
description: Exhaustive check that the `moderno` CLI (tooling/cli, `moderno add` / `moderno update`) never overwrites a consumer's edited or own files and never reports phantom local edits. Use before merging any change to tooling/cli/src/operations.ts, manifest.ts, hash.ts or the add/update cases of bin.ts, and when a user reports lost edits or a stuck "locally edited" conflict.
---

# Verify: the CLI never destroys a consumer's work

## What is checked, and why it matters

- **P1 no-clobber.** No `moderno add` or `moderno update` changes a file whose current content the consumer wrote, whether an edit or their own file at that path. The one exception is the one `tooling/cli/test/add.test.ts` promises ("reinstalls over the DESIGN.md it wrote itself"): `moderno add X` may reinstall X's own files that the CLI wrote. Files of X's `registryDependencies` get no such exception. A theme may append its `@import` to the styles entry, but every line the consumer wrote must stay.
  **Harm:** a consumer loses hand-made changes to copied components or blocks (the copy tiers exist so they can edit them) without any warning.
- **P2 no-phantom.** `moderno update` never reports `skipped-edited` for a file the consumer never wrote.
  **Harm:** the item is stuck. Every later update refuses to run, and the consumer cannot tell a real edit from a false one.

## How it works

`tooling/cli/formal/consumer-edits.ts` is a bounded exhaustive state-space search over the real code. It imports `addItem`, `updateItem` and `readManifest` and runs them on a real temp directory, the way `src/bin.ts` runs the `add` and `update` commands, with a fresh manifest read per command and `update` with no name meaning every installed item. Breadth-first search applies every operation in every reachable state:

- `moderno add button|hero|theme-x`, `moderno update button|hero|theme-x`, and `moderno update` with no name;
- the registry publishes v2, in which `hero` gains `hero-extra.tsx`;
- the consumer writes any one of the six targets: `src/components/ui/button.tsx`, `src/components/hero.tsx`, `src/components/hero-extra.tsx`, `src/styles/theme-x.css`, `DESIGN.md`, and the styles entry `src/styles/moderno.css`.

The fixture has one item per kind of file the CLI writes: an ejected primitive (`button`), a block that depends on it (`hero`), and a theme (`theme-x`) with a stylesheet that is wired into the styles entry and a root `DESIGN.md`. Because the search is breadth-first, each counterexample is the shortest sequence that breaks the property.

**Tool choice.** No practical verifier runs on this TypeScript, and the question is about orderings of commands. So this is explicit-state model checking of the real functions, not a hand-written model. A hand model (TLA+) could drift away from `operations.ts`. This check cannot drift, because it runs that file.

## Run it

```bash
node --experimental-strip-types tooling/cli/formal/consumer-edits.ts
```

- It takes about 30–70 s and needs Node ≥ 22. There are no dependencies beyond the repo.
- The default bound is every sequence of up to **6** operations (about 15k states). Every counterexample found so far needs 5 or fewer.
- `MAX_DEPTH=Infinity` explores to the fixpoint, every reachable state of the fixture: 135,504 states, about 20 min. Before the fixes it found exactly the same 7 counterexamples as the 6-step bound; after them, none. Run it after you change the fixture or the properties.
- `PROGRESS=1` prints states per depth on stderr.
- **Exit 0**: no new counterexamples. A finding listed in `KNOWN_FINDINGS` (reported but not yet fixed) prints as `known`, and one that no longer appears prints as `fixed`.
- **Exit 1**: a `NEW` counterexample. It is printed with the numbered steps that reach it.

## Does my change touch the verified code?

Rerun the check if your diff touches any of these:

| File                            | Functions covered                                                                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tooling/cli/src/operations.ts` | `addItem`, `resolveInstallOrder`, `writtenByCli`, `appendThemeImport`, `updateItem`, `pristineHashFor`, `readFileOrNull`, `writeFileEnsuringDir` |
| `tooling/cli/src/manifest.ts`   | `readManifest`, `writeManifest`                                                                                                                  |
| `tooling/cli/src/hash.ts`       | `hashContent`                                                                                                                                    |
| `tooling/cli/src/bin.ts`        | `case "add"` and `case "update"`, mirrored by `addOp` / `updateOp` in the checker                                                                |
| `tooling/cli/src/types.ts`      | `Manifest`, `ManifestEntry`, `RegistryItem` shapes                                                                                               |

**Sync commit:** the last commit that changed this file. Resolve it with:

```bash
SYNC=$(git log -1 --format=%H -- .claude/skills/verify-cli-consumer-edits/SKILL.md)
git diff --stat "$SYNC" -- tooling/cli/src/operations.ts tooling/cli/src/manifest.ts tooling/cli/src/hash.ts tooling/cli/src/bin.ts tooling/cli/src/types.ts
```

At that commit the checker was confirmed to describe the code above. Any output from the diff means covered code changed since then.

Move the sync commit forward, by committing a change to this file, only after you have read the new diff and confirmed that `addOp` and `updateOp` still call the functions the way `bin.ts` does, and that the fixture still covers every kind of file `addItem` and `updateItem` treat differently.

**Not covered:** `init`, `diff`, `list`, AGENTS.md writing, remote registries and network errors, multiple items in one `moderno add a b` command, deleted files, concurrent CLI runs, a crash partway through writing, and dependency chains deeper than one level. Moderno screens and flows nest further, so treat a deeper chain as a known gap.

## Read a failure: real bug or modeling error?

1. Replay the numbered steps by hand in a scratch project, or as a vitest case in `tooling/cli/test/`, with `createRegistry` over a temp registry, as `add.test.ts` does. If the real CLI does the harmful thing, it is a **real bug**. Report it with those steps. Do not weaken P1 or P2, do not add it to `KNOWN_FINDINGS`, and do not change product code unless the user asks.
2. It is a **modeling error** only when the checker does something the CLI cannot. For example, `addOp`/`updateOp` no longer match `bin.ts`, the fixture registry violates a rule the real registry enforces (`tooling/cli/src/tiers.ts`, `test/registry-integrity.test.ts`), or the behaviour is an intended rule written in the tests or `CONTEXT.md`. Fix the checker, and say in the change why.
3. If a change is meant to alter what the CLI promises, update the property comment at the top of the checker, the P1/P2 text above, and the tests that encode the promise, all together.

## Known findings

None are open. `KNOWN_FINDINGS` in the checker is empty, so any counterexample is `NEW` and fails the run.

The check found two bugs when it was written. Both are fixed in `tooling/cli/src/operations.ts`, and each has a regression test in `tooling/cli/test/consumer-edits.test.ts`:

1. **P1: `moderno add` reset an edited dependency.** Steps: `moderno add button` → the consumer edits `button.tsx` → `moderno add hero`, which overwrote the edit. Now `addItem` skips any installed dependency with an edited file and reports that file in `kept`.
2. **P2: a partly refused update left stale hashes.** `updateItem` rewrote the files it could, but did not save the manifest when one file was edited, so the next update reported the untouched files as edited. It now always records what it wrote, and keeps the old version until every file reaches the new one.

## Prove the check still bites

After you edit the checker, break the real code on purpose. Then confirm that you get `NEW` counterexamples, and revert:

```bash
sed -i '' 's/if (onDisk !== null \&\& pristine !== undefined \&\& hashContent(onDisk) !== pristine) {/if (false) {/' tooling/cli/src/operations.ts
node --experimental-strip-types tooling/cli/formal/consumer-edits.ts   # expect NEW P1 "moderno update … overwrote"
git checkout tooling/cli/src/operations.ts
```

(On Linux, use `sed -i` without `''`.) Last confirmed at the sync commit: this break produced 10 `NEW` P1 counterexamples (exit 1), and the clean code went back to exit 0 with no counterexamples.
