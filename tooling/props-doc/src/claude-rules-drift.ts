/**
 * Verifies the `## Rule → check` table in `CLAUDE.md` so that a renamed
 * `pnpm` script, deleted test file, or removed/disabled ESLint rule fails
 * `pnpm agent:check-drift` in CI instead of drifting silently.
 */
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface RuleCheckRow {
  line: number;
  rule: string;
  source: string;
  check: string;
}

export type RuleTableDriftReason =
  | "missing-table"
  | "missing-source-file"
  | "missing-script"
  | "missing-file"
  | "missing-eslint-rule"
  | "unrecognized-check"
  | "missing-check";

export interface RuleTableDriftIssue {
  reason: RuleTableDriftReason;
  line: number;
  rule: string;
  reference: string;
}

export interface RuleTableEnvironment {
  scripts: ReadonlySet<string>;
  fileExists: (relPath: string) => boolean;
  activeEslintRules: ReadonlySet<string>;
}

const TABLE_HEADING = /^##\s+Rule\s+(?:→|->)\s+check\s*$/i;
const NEXT_SECTION = /^##\s+/;
const BACKTICK_SPAN = /`([^`]+)`/g;
const SEPARATOR_CELL = /^:?-{3,}:?$/;
const ESLINT_PREFIX = "eslint:";
const PNPM_PREFIX = "pnpm ";
const FILE_EXTENSION = /\.[a-z0-9]+$/i;

/** Split a Markdown table row into trimmed cell strings. */
function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const body = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  return body.split("|").map((cell) => cell.trim());
}

/** Extract all data rows from the `## Rule → check` table in `CLAUDE.md`. */
export function parseRuleCheckTable(markdown: string): RuleCheckRow[] | null {
  const lines = markdown.split(/\r?\n/);
  const headingIndex = lines.findIndex((line) => TABLE_HEADING.test(line.trim()));
  if (headingIndex === -1) return null;

  const rows: RuleCheckRow[] = [];
  let headerSeen = false;
  let separatorSeen = false;

  for (let i = headingIndex + 1; i < lines.length; i++) {
    const trimmed = lines[i]!.trim();
    if (NEXT_SECTION.test(trimmed)) break;
    if (!trimmed.startsWith("|")) {
      if (separatorSeen) break;
      continue;
    }

    const cells = splitTableRow(trimmed);
    if (!headerSeen) {
      headerSeen = true;
      continue;
    }
    if (!separatorSeen) {
      if (cells.length >= 3 && cells.every((c) => SEPARATOR_CELL.test(c))) {
        separatorSeen = true;
        continue;
      }
      return null;
    }
    if (cells.length < 3) continue;
    rows.push({
      line: i + 1,
      rule: cells[0]!,
      source: cells[1]!,
      check: cells[2]!,
    });
  }

  return separatorSeen ? rows : null;
}

function backtickSpans(cell: string): string[] {
  return [...cell.matchAll(BACKTICK_SPAN)].map((m) => m[1]!.trim());
}

/** Check every row of the `## Rule → check` table against real repo checks. */
export function checkRuleTableDrift(
  markdown: string,
  env: RuleTableEnvironment,
): RuleTableDriftIssue[] {
  const rows = parseRuleCheckTable(markdown);
  if (!rows || rows.length === 0) {
    return [
      {
        reason: "missing-table",
        line: 1,
        rule: "CLAUDE.md",
        reference: "## Rule → check",
      },
    ];
  }

  const issues: RuleTableDriftIssue[] = [];

  for (const row of rows) {
    for (const ref of backtickSpans(row.source)) {
      if (!env.fileExists(ref)) {
        issues.push({
          reason: "missing-source-file",
          line: row.line,
          rule: row.rule,
          reference: ref,
        });
      }
    }

    const refs = backtickSpans(row.check);
    if (refs.length === 0) {
      if (!/judgment call/i.test(row.check)) {
        issues.push({
          reason: "missing-check",
          line: row.line,
          rule: row.rule,
          reference: row.check || "(empty)",
        });
      }
      continue;
    }

    for (const ref of refs) {
      if (ref.startsWith(PNPM_PREFIX)) {
        const script = ref.slice(PNPM_PREFIX.length).trim().split(/\s+/)[0] ?? "";
        if (!script || !env.scripts.has(script)) {
          issues.push({
            reason: "missing-script",
            line: row.line,
            rule: row.rule,
            reference: ref,
          });
        }
      } else if (ref.startsWith(ESLINT_PREFIX)) {
        const ruleId = ref.slice(ESLINT_PREFIX.length).trim();
        if (!ruleId || !env.activeEslintRules.has(ruleId)) {
          issues.push({
            reason: "missing-eslint-rule",
            line: row.line,
            rule: row.rule,
            reference: ref,
          });
        }
      } else if (ref.includes("/") && !/\s/.test(ref) && FILE_EXTENSION.test(ref)) {
        if (!env.fileExists(ref)) {
          issues.push({
            reason: "missing-file",
            line: row.line,
            rule: row.rule,
            reference: ref,
          });
        }
      } else {
        issues.push({
          reason: "unrecognized-check",
          line: row.line,
          rule: row.rule,
          reference: ref,
        });
      }
    }
  }

  return issues;
}

/**
 * Representative paths covering each file-scoped block in `eslint.config.js`
 * (library TS, Vue SFC, Svelte SFC, Astro docs, and Playwright e2e specs).
 */
const ESLINT_PROBE_FILES = [
  "packages/core/src/index.ts",
  "packages/vue/src/_.vue",
  "packages/svelte/src/_.svelte",
  "apps/docs/src/_.astro",
  "apps/docs/tests/e2e/_.spec.ts",
];

function isRuleEnabled(entry: unknown): boolean {
  const severity = Array.isArray(entry) ? entry[0] : entry;
  return severity !== undefined && severity !== 0 && severity !== "off";
}

/** Collect every ESLint rule id currently enabled for at least one probe path. */
export async function loadActiveEslintRules(repoRoot: string): Promise<Set<string>> {
  const eslintBin = join(repoRoot, "node_modules/.bin/eslint");
  const active = new Set<string>();
  const configs = await Promise.all(
    ESLINT_PROBE_FILES.map(async (file) => {
      const { stdout } = await execFileAsync(eslintBin, ["--print-config", file], {
        cwd: repoRoot,
        maxBuffer: 10 * 1024 * 1024,
      });
      return JSON.parse(stdout) as { rules?: Record<string, unknown> };
    }),
  );
  for (const cfg of configs) {
    for (const [ruleId, entry] of Object.entries(cfg.rules ?? {})) {
      if (isRuleEnabled(entry)) active.add(ruleId);
    }
  }
  return active;
}

/** Root `package.json` script names. */
export function loadRootScripts(repoRoot: string): Set<string> {
  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
  };
  return new Set(Object.keys(pkg.scripts ?? {}));
}

/** Check the real `CLAUDE.md` table against the repo at `repoRoot`. */
export async function checkClaudeRulesTable(repoRoot: string): Promise<{
  rowCount: number;
  issues: RuleTableDriftIssue[];
}> {
  const markdown = readFileSync(join(repoRoot, "CLAUDE.md"), "utf8");
  const rows = parseRuleCheckTable(markdown);
  const activeEslintRules = await loadActiveEslintRules(repoRoot);
  const issues = checkRuleTableDrift(markdown, {
    scripts: loadRootScripts(repoRoot),
    fileExists: (relPath) => existsSync(join(repoRoot, relPath)),
    activeEslintRules,
  });
  return { rowCount: rows?.length ?? 0, issues };
}
