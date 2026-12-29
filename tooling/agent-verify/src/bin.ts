#!/usr/bin/env node
/**
 * Single verification command (`pnpm agent:verify`) for agents, Stop hooks
 * (`.claude/settings.json`, `.cursor/hooks.json`), and pre-commit (`.githooks/pre-commit`).
 *
 * Flags:
 *   --hook    Stop-hook mode: quick checks only, no typecheck or tests. Exits 0 at once
 *             when nothing changed, when this exact tree already passed, or when another
 *             run is active in this checkout. Exits 2 on failure so Claude Code / Cursor
 *             blocks stopping and surfaces stderr, and 1 (does not block) if it runs out
 *             of time.
 *   --staged  Pre-commit mode: runs the fast subset on staged files only.
 *   --all     Full monorepo verification regardless of changed files.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectChangedFiles, stateDir, treeFingerprint } from "./git.ts";
import { buildVerifyPlan, type VerifyMode, type VerifyStep } from "./plan.ts";
import { runStep } from "./run-step.ts";
import { acquireLock, hasPassed, recordPass, releaseLock } from "./state.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** Total time for a Stop hook. The user waits for it at the end of every turn. */
const HOOK_BUDGET_MS = 120_000;

function parseMode(argv: ReadonlySet<string>): VerifyMode {
  if (argv.has("--all")) return "full";
  if (argv.has("--staged")) return "staged";
  return argv.has("--hook") ? "hook" : "changed";
}

async function runSteps(steps: readonly VerifyStep[], mode: VerifyMode): Promise<number> {
  const deadline = mode === "hook" ? Date.now() + HOOK_BUDGET_MS : undefined;

  for (const step of steps) {
    console.error(`[agent:verify] running ${step.name}...`);
    const timeoutMs = deadline && Math.max(deadline - Date.now(), 1);
    const result = await runStep(step, { cwd: repoRoot, timeoutMs });
    if (result === "passed") continue;

    if (result === "failed") {
      console.error(
        `\n✗ agent:verify failed at '${step.name}'. Fix the reported errors before stopping or committing.`,
      );
      return mode === "hook" ? 2 : 1;
    }
    console.error(`\n! agent:verify ${result} at '${step.name}'. The changes are not verified.`);
    return 1;
  }

  console.error(`✓ agent:verify passed (${steps.length} checks)`);
  return 0;
}

async function main(): Promise<number> {
  const mode = parseMode(new Set(process.argv.slice(2)));
  const changedFiles = collectChangedFiles(repoRoot, mode);
  if ((mode === "hook" || mode === "staged") && changedFiles.length === 0) return 0;

  const steps = buildVerifyPlan(changedFiles, mode);
  // Pre-commit checks staged files only, so it says nothing about the whole tree.
  const state = mode === "staged" ? undefined : stateDir(repoRoot);
  if (!state) return runSteps(steps, mode);

  const fingerprint = treeFingerprint(repoRoot);
  if (mode === "hook" && hasPassed(state, fingerprint)) return 0;

  const locked = acquireLock(state);
  if (mode === "hook" && !locked) {
    console.error("[agent:verify] skipped: another run is active in this checkout.");
    return 0;
  }
  try {
    const status = await runSteps(steps, mode);
    // An edit made during the run was not necessarily checked, so that tree has not passed.
    if (status === 0 && treeFingerprint(repoRoot) === fingerprint) recordPass(state, fingerprint);
    return status;
  } finally {
    if (locked) releaseLock(state);
  }
}

process.exit(await main());
