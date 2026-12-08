#!/usr/bin/env node
/**
 * Single verification command (`pnpm agent:verify`) for agents, Stop hooks
 * (`.claude/settings.json`, `.cursor/hooks.json`), and pre-commit (`.githooks/pre-commit`).
 *
 * Flags:
 *   --hook    Stop-hook mode: exits 0 immediately when no files changed; exits 2
 *             on failure so Claude Code / Cursor blocks stopping and surfaces stderr.
 *   --staged  Pre-commit mode: runs the fast subset on staged files only.
 *   --all     Full monorepo verification regardless of changed files.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildVerifyPlan, type VerifyMode } from "./plan.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");

function gitLines(args: string[]): string[] {
  try {
    return execFileSync("git", args, {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function collectChangedFiles(mode: VerifyMode): string[] {
  if (mode === "full") return [];
  if (mode === "staged") {
    return gitLines(["diff", "--cached", "--name-only", "--diff-filter=ACMR"]).filter((f) =>
      existsSync(join(repoRoot, f)),
    );
  }

  const files = new Set<string>([
    ...gitLines(["diff", "--name-only", "--diff-filter=ACMR"]),
    ...gitLines(["diff", "--cached", "--name-only", "--diff-filter=ACMR"]),
    ...gitLines(["ls-files", "--others", "--exclude-standard"]),
  ]);

  const branch = gitLines(["branch", "--show-current"])[0];
  if (branch && branch !== "main") {
    const mergeBase = gitLines(["merge-base", "HEAD", "main"])[0];
    if (mergeBase) {
      for (const f of gitLines([
        "diff",
        "--name-only",
        "--diff-filter=ACMR",
        `${mergeBase}...HEAD`,
      ])) {
        files.add(f);
      }
    }
  }

  return [...files].filter((f) => existsSync(join(repoRoot, f))).sort();
}

function main(): number {
  const argv = new Set(process.argv.slice(2));
  const hookMode = argv.has("--hook");
  const mode: VerifyMode = argv.has("--all") ? "full" : argv.has("--staged") ? "staged" : "changed";

  const changedFiles = collectChangedFiles(mode);

  if (hookMode && changedFiles.length === 0) {
    return 0;
  }
  if (mode === "staged" && changedFiles.length === 0) {
    return 0;
  }

  const steps = buildVerifyPlan(changedFiles, mode);
  if (steps.length === 0) {
    return 0;
  }

  const failures: string[] = [];

  for (const step of steps) {
    console.error(`[agent:verify] running ${step.name}...`);
    const result = spawnSync(step.cmd, step.args, {
      cwd: repoRoot,
      stdio: "inherit",
      env: process.env,
    });
    if (result.status !== 0) {
      failures.push(step.name);
      break;
    }
  }

  if (failures.length > 0) {
    console.error("");
    console.error(
      `✗ agent:verify failed at '${failures[0]}'. Fix the reported errors before stopping or committing.`,
    );
    return hookMode ? 2 : 1;
  }

  console.error(`✓ agent:verify passed (${steps.length} checks)`);
  return 0;
}

process.exit(main());
