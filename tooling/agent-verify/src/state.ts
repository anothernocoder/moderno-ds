/** What `agent:verify` remembers between runs: the last tree that passed, and who is running now. */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PASSED_FILE = "passed";
const LOCK_FILE = "lock";

function read(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

export function hasPassed(dir: string, fingerprint: string): boolean {
  return read(join(dir, PASSED_FILE)) === fingerprint;
}

export function recordPass(dir: string, fingerprint: string): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, PASSED_FILE), fingerprint);
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Takes the lock, or returns false while another live run holds it. A dead run's lock is replaced. */
export function acquireLock(dir: string, pid: number = process.pid): boolean {
  mkdirSync(dir, { recursive: true });
  const lock = join(dir, LOCK_FILE);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(lock, String(pid), { flag: "wx" });
      return true;
    } catch {
      const holder = Number(read(lock));
      if (holder > 0 && isAlive(holder)) return false;
      rmSync(lock, { force: true });
    }
  }
  return false;
}

export function releaseLock(dir: string, pid: number = process.pid): void {
  if (read(join(dir, LOCK_FILE)) === String(pid)) rmSync(join(dir, LOCK_FILE), { force: true });
}
