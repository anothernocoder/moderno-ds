#!/usr/bin/env node
/**
 * `pnpm check:react-first` — ADR-0013's guard over the frozen frameworks.
 *
 *   (no flags)              Compares the working tree, untracked files included,
 *                           with where the branch left `main`.
 *   --base <sha> --head <sha>  Compares two commits (CI).
 *   --require-label         Also fails on edits, unless `PR_LABELS` (a JSON
 *                           array) holds `frozen-fix`. Without it, edits are
 *                           only reported: a label exists on a PR, not locally.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  checkReactFirst,
  FROZEN_FIX_LABEL,
  parseNameStatus,
  type FileChange,
} from "./react-first.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const { values: options } = parseArgs({
  options: {
    base: { type: "string" },
    head: { type: "string", default: "HEAD" },
    "require-label": { type: "boolean", default: false },
  },
});

function git(...args: string[]): string {
  return execFileSync("git", ["-c", "core.quotePath=false", ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

/** Where this branch left `main`; the remote's `main` first, as the local one may be behind. */
function branchPoint(): string {
  for (const main of ["origin/main", "main"]) {
    try {
      return git("merge-base", "HEAD", main).trim();
    } catch {
      // This checkout does not have that ref: try the next one.
    }
  }
  throw new Error("check:react-first: neither origin/main nor main exists; fetch main first");
}

function listChanges(): FileChange[] {
  if (options.base) {
    return parseNameStatus(git("diff", "--name-status", "-M", `${options.base}...${options.head}`));
  }
  const untracked = git("ls-files", "--others", "--exclude-standard").split(/\r?\n/);
  return [
    ...parseNameStatus(git("diff", "--name-status", "-M", branchPoint())),
    ...untracked.filter(Boolean).map((path) => ({ path, added: true })),
  ];
}

function readRepoFile(path: string): string | null {
  const file = join(repoRoot, path);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

function report(title: string, paths: readonly string[]): void {
  console.error(title);
  for (const path of paths) console.error(`  - ${path}`);
}

const { added, unlabelledEdits } = checkReactFirst({
  changes: listChanges(),
  labels: JSON.parse(process.env.PR_LABELS || "[]") as string[],
  readFile: readRepoFile,
});
const editsFail = options["require-label"] && unlabelledEdits.length > 0;

if (added.length > 0) {
  report("✗ new files in a frozen framework (Vue, Svelte, Solid):", added);
  console.error(
    "Delete them. New work ships in React only (docs/adr/0013-react-first.md), even if the issue asks for all four frameworks.\n",
  );
}
if (unlabelledEdits.length > 0) {
  report(`${editsFail ? "✗" : "!"} edits in a frozen framework:`, unlabelledEdits);
  console.error(
    `Only a critical fix may do this, and its PR needs the '${FROZEN_FIX_LABEL}' label. The maintainer adds it: agents ask, they never add it themselves. Revert anything that ports a React feature.\n`,
  );
}

if (added.length > 0 || editsFail) process.exit(1);
console.log("✓ react-first (nothing new in Vue, Svelte or Solid)");
