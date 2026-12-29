import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { collectChangedFiles, treeFingerprint } from "../src/git.ts";

let repo: string;

function git(...args: string[]): void {
  const identity = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
  const config = [...identity, "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"];
  execFileSync("git", [...config, ...args], { cwd: repo, stdio: "ignore" });
}

function write(file: string, content: string): void {
  writeFileSync(join(repo, file), content);
}

function commit(file: string): void {
  write(file, file);
  git("add", file);
  git("commit", "-m", file);
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "agent-verify-"));
  git("init", "-b", "main");
  commit("first.ts");
});

afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe("tooling/agent-verify — changed files", () => {
  it("ignores work already merged into origin/main when the local main is behind", () => {
    git("switch", "-c", "feature");
    commit("merged.ts");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    commit("mine.ts");

    expect(collectChangedFiles(repo, "hook")).toEqual(["mine.ts"]);
  });

  it("falls back to the local main when there is no remote", () => {
    git("switch", "-c", "feature");
    commit("mine.ts");
    write("untracked.ts", "new");

    expect(collectChangedFiles(repo, "hook")).toEqual(["mine.ts", "untracked.ts"]);
  });
});

describe("tooling/agent-verify — tree fingerprint", () => {
  it("stays the same until a tracked, untracked or deleted file changes the tree", () => {
    const clean = treeFingerprint(repo);
    expect(treeFingerprint(repo)).toBe(clean);

    write("untracked.ts", "one");
    const untracked = treeFingerprint(repo);
    write("untracked.ts", "two");
    const edited = treeFingerprint(repo);
    rmSync(join(repo, "first.ts"));
    const deleted = treeFingerprint(repo);

    expect(new Set([clean, untracked, edited, deleted]).size).toBe(4);
  });
});
