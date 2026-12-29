/** Git reads that tell `agent:verify` what changed and whether it was already verified. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { VerifyMode } from "./plan.ts";

function gitLines(repoRoot: string, args: string[]): string[] {
  try {
    return execFileSync("git", ["-c", "core.quotePath=false", ...args], {
      cwd: repoRoot,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Where this branch left `main`; the remote's `main` first, as the local one may be behind. */
export function branchPoint(repoRoot: string): string | undefined {
  for (const main of ["origin/main", "main"]) {
    const [commit] = gitLines(repoRoot, ["merge-base", "HEAD", main]);
    if (commit) return commit;
  }
  return undefined;
}

export function collectChangedFiles(repoRoot: string, mode: VerifyMode): string[] {
  if (mode === "full") return [];
  const present = (file: string) => existsSync(join(repoRoot, file));
  const diff = ["diff", "--name-only", "--diff-filter=ACMR"];
  if (mode === "staged") return gitLines(repoRoot, [...diff, "--cached"]).filter(present);

  const files = new Set([
    ...gitLines(repoRoot, diff),
    ...gitLines(repoRoot, [...diff, "--cached"]),
    ...gitLines(repoRoot, ["ls-files", "--others", "--exclude-standard"]),
  ]);

  const [branch] = gitLines(repoRoot, ["branch", "--show-current"]);
  const base = branch && branch !== "main" ? branchPoint(repoRoot) : undefined;
  if (base) {
    for (const file of gitLines(repoRoot, [...diff, `${base}...HEAD`])) files.add(file);
  }

  return [...files].filter(present).sort();
}

/** Identifies the exact content of the checkout: its commit, its base and every uncommitted file. */
export function treeFingerprint(repoRoot: string): string {
  const hash = createHash("sha256");
  hash.update(`${gitLines(repoRoot, ["rev-parse", "HEAD"])[0]}\0${branchPoint(repoRoot)}\0`);

  const uncommitted = new Set([
    ...gitLines(repoRoot, ["diff", "HEAD", "--name-only", "--no-renames"]),
    ...gitLines(repoRoot, ["ls-files", "--others", "--exclude-standard"]),
  ]);
  for (const file of [...uncommitted].sort()) {
    const path = join(repoRoot, file);
    hash.update(`${file}\0`);
    hash.update(existsSync(path) && statSync(path).isFile() ? readFileSync(path) : "(no file)");
    hash.update("\0");
  }
  return hash.digest("hex");
}

/** This checkout's own git directory, so worktrees never share state and nothing gets committed. */
export function stateDir(repoRoot: string): string | undefined {
  const [gitDir] = gitLines(repoRoot, ["rev-parse", "--git-dir"]);
  return gitDir ? join(resolve(repoRoot, gitDir), "agent-verify") : undefined;
}
