/** Runs one verification step so that it never outlives the run that started it. */
import { spawn, type ChildProcess } from "node:child_process";
import type { VerifyStep } from "./plan.ts";

export type StepResult = "passed" | "failed" | "timed out" | "interrupted";

export interface RunStepOptions {
  cwd: string;
  /** Stops the step after this long. Without it, the step may take as long as it needs. */
  timeoutMs?: number;
}

const STOP_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
const PARENT_CHECK_MS = 1_000;
const KILL_GRACE_MS = 2_000;

/** Signals the step's whole process group: `pnpm`, the tool it runs and that tool's workers. */
function signalGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (!child.pid) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

export function runStep(step: VerifyStep, { cwd, timeoutMs }: RunStepOptions): Promise<StepResult> {
  return new Promise((done) => {
    // `detached` gives the step its own process group, which is what makes it killable as a whole.
    const child = spawn(step.cmd, step.args, {
      cwd,
      detached: true,
      stdio: ["ignore", "inherit", "inherit"],
    });
    let stopped: StepResult | undefined;
    let forceKill: NodeJS.Timeout | undefined;

    const stop = (result: StepResult) => {
      if (stopped) return;
      stopped = result;
      signalGroup(child, "SIGTERM");
      forceKill = setTimeout(() => signalGroup(child, "SIGKILL"), KILL_GRACE_MS);
    };
    const interrupt = () => stop("interrupted");

    for (const signal of STOP_SIGNALS) process.on(signal, interrupt);
    // A cancelled hook may be orphaned without receiving any signal.
    const parent = process.ppid;
    const parentCheck = setInterval(() => {
      if (process.ppid !== parent) interrupt();
    }, PARENT_CHECK_MS);
    const deadline =
      timeoutMs === undefined ? undefined : setTimeout(() => stop("timed out"), timeoutMs);

    const finish = (result: StepResult) => {
      for (const signal of STOP_SIGNALS) process.off(signal, interrupt);
      clearInterval(parentCheck);
      clearTimeout(deadline);
      clearTimeout(forceKill);
      // The step's leader is gone, but a worker that ignored SIGTERM may not be.
      if (stopped) signalGroup(child, "SIGKILL");
      done(stopped ?? result);
    };
    child.on("error", () => finish("failed"));
    child.on("exit", (code) => finish(code === 0 ? "passed" : "failed"));
  });
}
