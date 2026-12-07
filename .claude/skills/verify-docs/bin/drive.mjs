// Run one journey module against the docs instance docsctl started.
// Invoked by `docsctl drive`; reads BASE_URL, ARTIFACTS and DOCS_DIR from the env.
//
// A journey is an ES module whose default export is
//   async ({ page, expect, step, snap, baseURL }) => { ... }
// `step(label, fn)` records each user action and its outcome in steps.json.
// `snap(name)` saves <name>.png and <name>.aria.yml (accessibility tree) to ARTIFACTS.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const { BASE_URL, ARTIFACTS, DOCS_DIR } = process.env;
const journeyPath = process.argv[2];
if (!BASE_URL || !ARTIFACTS || !DOCS_DIR || !journeyPath) {
  console.error("drive.mjs: run it through `docsctl drive <journey>`");
  process.exit(2);
}
mkdirSync(ARTIFACTS, { recursive: true });

// Use the Playwright the docs e2e suite pins, so the browser build matches CI.
const require = createRequire(join(DOCS_DIR, "package.json"));
const { chromium, expect } = require("@playwright/test");

const steps = [];
const consoleErrors = [];
const browser = await chromium.launch();
const context = await browser.newContext({
  baseURL: BASE_URL,
  viewport: { width: 1280, height: 900 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
page.on("console", (m) => m.type() === "error" && consoleErrors.push(`${page.url()} ${m.text()}`));
page.on("pageerror", (e) => consoleErrors.push(`${page.url()} pageerror: ${e.message}`));

async function snap(name) {
  await page.screenshot({ path: join(ARTIFACTS, `${name}.png`), fullPage: false });
  writeFileSync(join(ARTIFACTS, `${name}.aria.yml`), await page.locator("body").ariaSnapshot());
  return name;
}

async function step(label, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    steps.push({
      label,
      ok: true,
      url: page.url(),
      ms: Date.now() - started,
      detail: detail ?? null,
    });
    console.log(`  ok   ${label}`);
  } catch (error) {
    steps.push({ label, ok: false, url: page.url(), error: String(error?.message ?? error) });
    console.log(`  FAIL ${label}\n       ${String(error?.message ?? error).split("\n")[0]}`);
    throw error;
  }
}

let failed = false;
try {
  const journey = (await import(pathToFileURL(journeyPath).href)).default;
  await journey({ page, expect, step, snap, baseURL: BASE_URL });
} catch {
  failed = true;
  await snap("failure").catch(() => {});
} finally {
  writeFileSync(
    join(ARTIFACTS, "steps.json"),
    JSON.stringify(
      { journey: journeyPath, baseURL: BASE_URL, failed, steps, consoleErrors },
      null,
      2,
    ),
  );
  await browser.close();
}
if (consoleErrors.length)
  console.log(`  note ${consoleErrors.length} console error(s), see steps.json`);
console.log(`${failed ? "FAILED" : "PASSED"} — evidence in ${ARTIFACTS}`);
process.exit(failed ? 1 : 0);
