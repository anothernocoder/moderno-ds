import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acquireLock, hasPassed, recordPass, releaseLock } from "../src/state.ts";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "agent-verify-state-"));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("tooling/agent-verify — state", () => {
  it("remembers only the last tree that passed", () => {
    expect(hasPassed(dir, "a")).toBe(false);
    recordPass(dir, "a");
    expect(hasPassed(dir, "a")).toBe(true);
    recordPass(dir, "b");
    expect(hasPassed(dir, "a")).toBe(false);
  });

  it("lets one live run hold the lock at a time", () => {
    expect(acquireLock(dir)).toBe(true);
    expect(acquireLock(dir, process.ppid)).toBe(false);

    releaseLock(dir, process.ppid);
    expect(acquireLock(dir, process.ppid)).toBe(false);

    releaseLock(dir);
    expect(acquireLock(dir, process.ppid)).toBe(true);
  });

  it("replaces the lock of a run that died", () => {
    const dead = spawnSync(process.execPath, ["-e", ""]).pid;
    expect(acquireLock(dir, dead)).toBe(true);
    expect(acquireLock(dir)).toBe(true);
  });
});
