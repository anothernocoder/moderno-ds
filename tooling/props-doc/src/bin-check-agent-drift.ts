#!/usr/bin/env node
/**
 * CI guard (issue #45) — fail the build if a vertical-slice primitive is
 * missing its `agent:` MDX front-matter block, or if `props-doc`'s generated
 * props hash for that component no longer matches the `agentPropsHash` the
 * block was last reviewed against. Reads the English docs directly (guidance
 * is authored once in English, see `mdx-frontmatter.ts`) rather than building
 * a full `moderno.agent.json`, so this runs standalone in CI without a prior
 * package build.
 *
 * Blocks (ADR-0012): each block's props hash must match the one `pnpm gen`
 * recorded in `blocks.generated.ts`, so a block whose props changed without
 * `pnpm gen` fails here.
 */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AGENT_COMPONENTS,
  computePropsHash,
  resolveComponentProps,
  type AgentGuidance,
} from "./agent-manifest.ts";
import { checkAgentDrift, type AgentDriftCheckInput } from "./agent-drift.ts";
import { checkBlockDrift, currentBlockHashes } from "./agent-blocks.ts";
import { BLOCK_PROPS_HASHES } from "./blocks.generated.ts";
import { checkClaudeRulesTable, type RuleTableDriftReason } from "./claude-rules-drift.ts";
import { readFrontmatter } from "./mdx-frontmatter.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");
const REACT_TSCONFIG = join(repoRoot, "packages/react/tsconfig.json");
const DOCS_EN_DIR = join(repoRoot, "apps/docs/src/content/docs/en");

async function main(): Promise<number> {
  const docsByName = resolveComponentProps(AGENT_COMPONENTS, REACT_TSCONFIG);

  const inputs: AgentDriftCheckInput[] = AGENT_COMPONENTS.map((c) => {
    const frontmatter = readFrontmatter(join(DOCS_EN_DIR, `${c.slug}.mdx`));
    return {
      name: c.name,
      slug: c.slug,
      agent: frontmatter.agent as AgentGuidance | undefined,
      agentPropsHash: frontmatter.agentPropsHash as string | undefined,
      currentPropsHash: computePropsHash(docsByName.get(c.name)?.props ?? []),
    };
  });

  const issues = checkAgentDrift(inputs);
  if (issues.length > 0) {
    console.error("✗ agent: block drift detected:");
    for (const issue of issues) {
      const file = `apps/docs/src/content/docs/en/${issue.slug}.mdx`;
      if (issue.reason === "missing-agent-block") {
        console.error(`  ${issue.name} (${file}) — missing an agent: front-matter block`);
      } else {
        console.error(
          `  ${issue.name} (${file}) — props changed since the agent: block was last reviewed; ` +
            "update the block's guidance and set agentPropsHash to the value reported below",
        );
      }
    }
    console.error("");
    console.error("current props hashes:");
    for (const { name, currentPropsHash } of inputs) {
      console.error(`  ${name}: ${currentPropsHash}`);
    }
    return 1;
  }

  console.log(`✓ agent: blocks current for all ${AGENT_COMPONENTS.length} components`);
  if (checkBlocks() !== 0) return 1;
  return checkClaudeRules();
}

const BLOCK_DRIFT_MESSAGES = {
  "props-changed": "props changed since the last `pnpm gen`",
  "not-generated": "new block, not generated yet",
  removed: "block deleted, still generated",
} as const;

function checkBlocks(): number {
  const issues = checkBlockDrift(BLOCK_PROPS_HASHES, currentBlockHashes(repoRoot));
  if (issues.length > 0) {
    console.error("✗ block manifest drift detected, run `pnpm gen`:");
    for (const { slug, reason } of issues) {
      console.error(`  ${slug} (registry/blocks/${slug}) — ${BLOCK_DRIFT_MESSAGES[reason]}`);
    }
    return 1;
  }
  console.log(`✓ manifest current for all ${Object.keys(BLOCK_PROPS_HASHES).length} blocks`);
  return 0;
}

const RULE_TABLE_MESSAGES: Record<RuleTableDriftReason, string> = {
  "missing-table": "CLAUDE.md is missing a `## Rule → check` table",
  "missing-source-file": "source document does not exist",
  "missing-script": "pnpm script not found in root package.json",
  "missing-file": "referenced check file does not exist",
  "missing-eslint-rule": "ESLint rule is not enabled in eslint.config.js",
  "unrecognized-check": "check reference must be `pnpm <script>`, `eslint:<rule>`, or a file path",
  "missing-check": "row has no mechanical check and is not marked as a judgment call",
};

async function checkClaudeRules(): Promise<number> {
  const { rowCount, issues } = await checkClaudeRulesTable(repoRoot);
  if (issues.length > 0) {
    console.error("✗ CLAUDE.md Rule → check table drift detected:");
    for (const issue of issues) {
      console.error(
        `  CLAUDE.md:${issue.line} (${issue.reference}) — ${RULE_TABLE_MESSAGES[issue.reason]}`,
      );
    }
    return 1;
  }
  console.log(`✓ CLAUDE.md Rule → check table verified (${rowCount} rules)`);
  return 0;
}

process.exit(await main());
