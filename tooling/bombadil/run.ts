#!/usr/bin/env node
/**
 * Build the docs if needed, serve `apps/docs/dist` over HTTP, and run
 * `bombadil browser test` against a single docs page.
 *
 * Usage:
 *   node --experimental-strip-types tooling/bombadil/run.ts <slug> [bombadil flags...]
 *
 * Pass `--headed` to open a visible browser window.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(import.meta.url), "../../..");
const [slug, ...rawArgs] = process.argv.slice(2);

if (!slug) {
  console.error("Usage: run.ts <page-slug> [bombadil flags...]");
  process.exit(1);
}

const extraArgs = rawArgs.filter((arg) => arg !== "--");
const headed = extraArgs.includes("--headed");
const forwardedArgs = extraArgs.filter((arg) => arg !== "--headed");

const hasFlag = (name: string) =>
  forwardedArgs.some((arg) => arg === name || arg.startsWith(`${name}=`));

const port = Number(process.env.PORT ?? 4321);
const origin = `http://127.0.0.1:${port}/en/${slug}/`;
const allowUrl = `http://127.0.0.1:${port}/en/${slug}/*`;
const specPath = resolve(root, "tooling/bombadil", `${slug}.ts`);
const defaultOutputPath = resolve(
  root,
  process.env.BOMBADIL_OUTPUT_PATH ?? `test-results/bombadil/${slug}.bin`,
);
const defaultTimeLimit = process.env.BOMBADIL_TIME_LIMIT ?? "3m";

if (!existsSync(specPath)) {
  console.error(`Bombadil spec not found: ${specPath}`);
  process.exit(1);
}

const pageHtml = resolve(root, "apps/docs/dist/en", slug, "index.html");
if (!existsSync(pageHtml)) {
  console.log(`Built docs missing at ${pageHtml}; building docs first...`);
  for (const args of [["theme:build"], ["--filter", "@moderno-ui/docs...", "build"]]) {
    const build = spawnSync("pnpm", args, { cwd: root, stdio: "inherit" });
    if (build.status !== 0) process.exit(build.status ?? 1);
  }
}

async function waitForUrl(url: string, timeoutMs: number, isAlive: () => boolean): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isAlive()) {
      throw new Error("Docs server exited before becoming ready.");
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Server not listening yet.
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const serverScript = resolve(root, "apps/docs/scripts/serve-dist.ts");
const server = spawn(process.execPath, ["--experimental-strip-types", serverScript], {
  cwd: root,
  env: { ...process.env, HOST: "127.0.0.1", PORT: String(port) },
  stdio: "inherit",
});

let serverExited = false;
server.once("exit", () => {
  serverExited = true;
});

const stopServer = () => {
  if (!serverExited) server.kill("SIGTERM");
};
process.once("SIGINT", stopServer);
process.once("SIGTERM", stopServer);

try {
  await waitForUrl(origin, 15_000, () => !serverExited);

  const isReproduce = hasFlag("--reproduce");
  const bombadilArgs = ["browser", "test"];

  if (!headed && !hasFlag("--headless")) bombadilArgs.push("--headless");
  if (process.platform === "linux" && !hasFlag("--no-sandbox")) bombadilArgs.push("--no-sandbox");
  if (!hasFlag("--allow-url")) bombadilArgs.push("--allow-url", allowUrl);
  if (!isReproduce && !hasFlag("--time-limit")) {
    bombadilArgs.push(`--time-limit=${defaultTimeLimit}`);
  }
  if (!isReproduce && !hasFlag("--exit-on-violation")) {
    bombadilArgs.push("--exit-on-violation");
  }
  if (!hasFlag("--output-path")) {
    mkdirSync(dirname(defaultOutputPath), { recursive: true });
    bombadilArgs.push("--output-path", defaultOutputPath);
    if (!hasFlag("--output-path-overwrite")) bombadilArgs.push("--output-path-overwrite");
  }

  bombadilArgs.push(...forwardedArgs, origin, specPath);

  const bombadilBin = resolve(root, "node_modules/.bin/bombadil");
  const result = spawnSync(bombadilBin, bombadilArgs, {
    cwd: root,
    stdio: "inherit",
  });

  process.exitCode = result.status ?? 1;
} finally {
  stopServer();
}
