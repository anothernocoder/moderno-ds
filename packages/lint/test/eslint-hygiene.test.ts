import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const eslint = new ESLint({ cwd: repoRoot });

async function ruleIds(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => m.ruleId).filter((id): id is string => id !== null);
}

describe("eslint.config.js — hygiene rules for library and registry source", () => {
  it("rejects leftover console.* calls in packages/*/src and registry/**", async () => {
    expect(
      await ruleIds(
        "packages/core/src/example.ts",
        `export function greet(name: string) { console.log(name); return name; }\n`,
      ),
    ).toContain("no-console");

    expect(
      await ruleIds(
        "registry/blocks/demo/react/Demo.tsx",
        `export function Demo() { console.debug("debug"); return null; }\n`,
      ),
    ).toContain("no-console");
  });

  it("still permits console output in CLI entrypoints", async () => {
    expect(
      await ruleIds("packages/mcp/src/bin.ts", `console.error("mcp started");\n`),
    ).not.toContain("no-console");
    expect(
      await ruleIds("packages/lint/src/bin.ts", `console.error("lint failed");\n`),
    ).not.toContain("no-console");
  });

  it("rejects debugger statements, unreachable code, and unused destructured props", async () => {
    const ids = await ruleIds(
      "packages/react/src/example.tsx",
      `export function Demo({ used, unusedProp }: { used: string; unusedProp?: boolean }) {\n` +
        `  debugger;\n` +
        `  return used;\n` +
        `  return "unreachable";\n` +
        `}\n`,
    );
    expect(ids).toContain("no-debugger");
    expect(ids).toContain("no-unreachable");
    expect(ids).toContain("@typescript-eslint/no-unused-vars");
  });

  it("rejects unused props and emits in Vue SFCs", async () => {
    const ids = await ruleIds(
      "registry/blocks/demo/vue/Demo.vue",
      `<script setup lang="ts">\n` +
        `const props = defineProps<{ used: string; deadProp: number }>();\n` +
        `defineEmits<{ unused: [] }>();\n` +
        `</script>\n` +
        `<template><div>{{ props.used }}</div></template>\n`,
    );
    expect(ids).toContain("vue/no-unused-properties");
    expect(ids).toContain("vue/no-unused-emit-declarations");
  });

  it("enforces max-lines, max-lines-per-function, and complexity ratchets in packages/*/src", async () => {
    const manyBranches = Array.from(
      { length: 27 },
      (_, i) => `  if (n === ${i}) return ${i};`,
    ).join("\n");
    const complexIds = await ruleIds(
      "packages/core/src/example.ts",
      `export function tooComplex(n: number) {\n${manyBranches}\n  return -1;\n}\n`,
    );
    expect(complexIds).toContain("complexity");

    const longBody = Array.from({ length: 180 }, (_, i) => `  const v${i} = ${i};`).join("\n");
    const longFnIds = await ruleIds(
      "packages/core/src/example.ts",
      `export function tooLong() {\n${longBody}\n  return 0;\n}\n`,
    );
    expect(longFnIds).toContain("max-lines-per-function");

    const manyLines = Array.from({ length: 455 }, (_, i) => `export const c${i} = ${i};`).join(
      "\n",
    );
    const longFileIds = await ruleIds("packages/core/src/example.ts", `${manyLines}\n`);
    expect(longFileIds).toContain("max-lines");
  });
});
