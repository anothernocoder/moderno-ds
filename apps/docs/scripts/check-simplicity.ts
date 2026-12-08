#!/usr/bin/env node
/**
 * CI guard — enforces CLAUDE.md "Keep the docs simple" over all MDX docs pages
 * and live example files (sentence length, banned filler/jargon words, and
 * compact code examples).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkDocsSimplicity } from "../src/i18n/simplicity.ts";

const here = resolve(fileURLToPath(import.meta.url), "..");
const repoRoot = resolve(here, "../..");
const contentDir = resolve(here, "../src/content/docs");
const examplesDir = resolve(here, "../src/examples");

function walk(dir: string, extRe: RegExp): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, extRe));
    else if (extRe.test(entry.name)) out.push(full);
  }
  return out;
}

const pages = walk(contentDir, /\.mdx?$/).map((file) => ({
  id: relative(repoRoot, file),
  content: readFileSync(file, "utf8"),
}));

const examples = walk(examplesDir, /\.(?:tsx|vue|svelte)$/).map((file) => ({
  id: relative(repoRoot, file),
  content: readFileSync(file, "utf8"),
}));

const result = checkDocsSimplicity(pages, examples);

if (!result.ok) {
  console.error(`✗ docs simplicity violations (${result.issues.length}):`);
  for (const issue of result.issues) {
    console.error(`  ${issue.id}:${issue.line} [${issue.rule}] ${issue.message}`);
  }
  process.exit(1);
}

console.log(
  `✓ docs simplicity (${result.checkedPages} pages, ${result.checkedExamples} example files)`,
);
