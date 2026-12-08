#!/usr/bin/env node
/**
 * CI guard — fails when `packages/*\/src` behavior files change without a
 * corresponding test file change, unless the PR carries `no-test-needed`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkTestsChanged, NO_TEST_NEEDED_LABEL } from "./tests-changed.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");

function parseArgs(argv: string[]) {
  let base: string | undefined;
  let head = "HEAD";
  let staged = false;
  const labels: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--base") base = argv[++i];
    else if (arg === "--head") head = argv[++i] ?? "HEAD";
    else if (arg === "--staged") staged = true;
    else if (arg === "--labels") {
      const raw = argv[++i] ?? "";
      labels.push(...raw.split(",").filter(Boolean));
    }
  }

  const envLabels = process.env.PR_LABELS?.trim();
  if (envLabels) {
    if (envLabels.startsWith("[")) {
      try {
        const parsed = JSON.parse(envLabels) as unknown;
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === "string") labels.push(item);
          }
        }
      } catch {
        labels.push(...envLabels.split(",").filter(Boolean));
      }
    } else {
      labels.push(...envLabels.split(",").filter(Boolean));
    }
  }

  return { base, head, staged, labels };
}

function listChangedFiles(opts: { base?: string; head: string; staged: boolean }): string[] {
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" })
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

  if (opts.staged) {
    return git(["diff", "--cached", "--name-only"]);
  }
  if (opts.base) {
    try {
      return git(["diff", "--name-only", `${opts.base}...${opts.head}`]);
    } catch {
      return git(["diff", "--name-only", `${opts.base}..${opts.head}`]);
    }
  }
  const baseRef = process.env.GITHUB_BASE_REF;
  if (baseRef) {
    try {
      return git(["diff", "--name-only", `origin/${baseRef}...${opts.head}`]);
    } catch {
      // Fall through to local diff
    }
  }
  const unstaged = git(["diff", "--name-only"]);
  const stagedFiles = git(["diff", "--cached", "--name-only"]);
  return [...new Set([...unstaged, ...stagedFiles])];
}

function readRepoFile(relPath: string): string | null {
  const full = join(repoRoot, relPath);
  if (!existsSync(full)) return null;
  try {
    return readFileSync(full, "utf8");
  } catch {
    return null;
  }
}

const opts = parseArgs(process.argv.slice(2));
const changedFiles = listChangedFiles(opts);
const result = checkTestsChanged({
  changedFiles,
  labels: opts.labels,
  readFile: readRepoFile,
});

if (result.bypassedByLabel) {
  console.log(`✓ tests-changed bypassed via '${NO_TEST_NEEDED_LABEL}' label`);
  process.exit(0);
}

if (!result.ok) {
  console.error("✗ packages/*/src changed without any accompanying test file:");
  for (const file of result.behaviorFiles) {
    console.error(`  - ${file}`);
  }
  console.error("");
  console.error(
    `Add or update a test for this behavior change, or apply the '${NO_TEST_NEEDED_LABEL}' PR label if no test is needed.`,
  );
  process.exit(1);
}

if (result.behaviorFiles.length === 0) {
  console.log(
    `✓ tests-changed (${changedFiles.length} files inspected, no packages/*/src behavior changes)`,
  );
} else {
  console.log(
    `✓ tests-changed (${result.behaviorFiles.length} behavior file(s) accompanied by ${result.testFiles.length} test file(s))`,
  );
}
