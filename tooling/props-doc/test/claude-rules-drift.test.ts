import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  checkClaudeRulesTable,
  checkRuleTableDrift,
  parseRuleCheckTable,
  type RuleTableEnvironment,
} from "../src/claude-rules-drift.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const BASE_ENV: RuleTableEnvironment = {
  scripts: new Set(["lint", "gen", "test"]),
  fileExists: (relPath) =>
    ["CLAUDE.md", "CONTRACT.md", "packages/core/test/framework-helpers.test.ts"].includes(relPath),
  activeEslintRules: new Set(["no-console", "vue/no-unused-properties"]),
};

describe("CLAUDE.md Rule → check drift guard", () => {
  it("fails when CLAUDE.md has no Rule → check table", () => {
    const issues = checkRuleTableDrift("# Moderno\n\nSome rules without a table.\n", BASE_ENV);
    expect(issues).toEqual([
      {
        reason: "missing-table",
        line: 1,
        rule: "CLAUDE.md",
        reference: "## Rule → check",
      },
    ]);
  });

  it("passes when every script, file, eslint rule, and judgment call is valid", () => {
    const md = [
      "## Rule → check",
      "",
      "| Rule | Source | Check |",
      "| --- | --- | --- |",
      "| Generated files | `CLAUDE.md` | `pnpm gen --check` |",
      "| Shared helpers | `CLAUDE.md` | `packages/core/test/framework-helpers.test.ts` |",
      "| No debug logs | `CLAUDE.md` | `pnpm lint` (`eslint:no-console`, `eslint:vue/no-unused-properties`) |",
      "| Keep docs simple | `CLAUDE.md`, `CONTRACT.md` | Judgment call — no mechanical check |",
    ].join("\n");
    expect(parseRuleCheckTable(md)).toHaveLength(4);
    expect(checkRuleTableDrift(md, BASE_ENV)).toEqual([]);
  });

  it("catches missing scripts, deleted files, disabled eslint rules, typos, and unlabelled rows", () => {
    const md = [
      "## Rule → check",
      "",
      "| Rule | Source | Check |",
      "| --- | --- | --- |",
      "| Renamed script | `CLAUDE.md` | `pnpm check:old` |",
      "| Deleted test | `CLAUDE.md` | `packages/core/test/deleted.test.ts` |",
      "| Removed lint rule | `CLAUDE.md` | `eslint:no-removed-rule` |",
      "| Typo reference | `CLAUDE.md` | `pnm lint` |",
      "| Unmarked row | `CLAUDE.md` | Reviewed in PRs |",
      "| Missing source | `MISSING.md` | Judgment call — no mechanical check |",
    ].join("\n");

    const issues = checkRuleTableDrift(md, BASE_ENV);
    expect(issues.map((i) => [i.reason, i.reference])).toEqual([
      ["missing-script", "pnpm check:old"],
      ["missing-file", "packages/core/test/deleted.test.ts"],
      ["missing-eslint-rule", "eslint:no-removed-rule"],
      ["unrecognized-check", "pnm lint"],
      ["missing-check", "Reviewed in PRs"],
      ["missing-source-file", "MISSING.md"],
    ]);
  });

  it("verifies the live CLAUDE.md table against the repository", async () => {
    const { rowCount, issues } = await checkClaudeRulesTable(repoRoot);
    expect(rowCount).toBeGreaterThanOrEqual(15);
    expect(issues).toEqual([]);
  });
});
