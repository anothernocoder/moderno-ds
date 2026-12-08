#!/usr/bin/env node
/**
 * Fast PostToolUse hook for Claude Code (Edit|Write): runs ESLint on the single
 * touched file so lint errors surface immediately after an edit.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isLintableFile } from "./plan.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");

function readStdinPath(): string | null {
  if (process.stdin.isTTY) return null;
  try {
    const raw = readFileSync(0, "utf8").trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { tool_input?: { file_path?: unknown } };
    const fp = parsed.tool_input?.file_path;
    return typeof fp === "string" ? fp : null;
  } catch {
    return null;
  }
}

const filePath = process.argv[2] ?? readStdinPath();
if (!filePath) process.exit(0);

const absPath = isAbsolute(filePath) ? filePath : resolve(repoRoot, filePath);
const relPath = relative(repoRoot, absPath).replace(/\\/g, "/");
if (relPath.startsWith("..") || !existsSync(absPath) || !isLintableFile(relPath)) {
  process.exit(0);
}

const result = spawnSync("pnpm", ["exec", "eslint", relPath], {
  cwd: repoRoot,
  stdio: "inherit",
});

if (result.status !== 0) {
  console.error(`✗ post-edit lint failed on ${relPath}`);
  process.exit(2);
}
