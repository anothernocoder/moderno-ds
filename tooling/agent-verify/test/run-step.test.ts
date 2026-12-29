import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runStep } from "../src/run-step.ts";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "agent-verify-step-"));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const shell = (script: string) => ({ name: "step", cmd: "sh", args: ["-c", script] });

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("tooling/agent-verify — run step", () => {
  it("reports whether the command passed", async () => {
    expect(await runStep(shell("exit 0"), { cwd: dir })).toBe("passed");
    expect(await runStep(shell("exit 3"), { cwd: dir })).toBe("failed");
    expect(await runStep({ name: "x", cmd: "no-such-command", args: [] }, { cwd: dir })).toBe(
      "failed",
    );
  });

  it("kills the step's own children when it is stopped", async () => {
    const pidFile = join(dir, "pid");
    const step = runStep(shell("sleep 60 & echo $! > pid; wait"), { cwd: dir });
    await vi.waitFor(
      () => expect(existsSync(pidFile) && readFileSync(pidFile, "utf8")).toMatch(/\n/),
      {
        timeout: 20_000,
      },
    );

    process.emit("SIGTERM", "SIGTERM");

    expect(await step).toBe("interrupted");
    const grandchild = Number(readFileSync(pidFile, "utf8"));
    await vi.waitFor(() => expect(isAlive(grandchild)).toBe(false), { timeout: 10_000 });
  });

  it("stops a step that runs out of time", async () => {
    expect(await runStep(shell("sleep 60"), { cwd: dir, timeoutMs: 50 })).toBe("timed out");
  });
});
