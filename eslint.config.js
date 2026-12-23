import js from "@eslint/js";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";
import globals from "globals";
import vue from "eslint-plugin-vue";
import svelte from "eslint-plugin-svelte";
import astro from "eslint-plugin-astro";
import { e2eSchemeLoopPlugin } from "./tooling/eslint/e2e-scheme-loop.js";
import { suppressionHygienePlugin } from "./tooling/eslint/suppression-hygiene.js";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/.svelte-kit/**",
      "**/coverage/**",
      "node_modules/**",
      ".agents/**",
      "**/.astro/**",
      "**/.vercel/**",
      "apps/docs/public/r/**",
      "apps/docs/src/generated/**",
      // Stale worktrees from earlier workflow runs are whole copies of the repo.
      ".claude/worktrees/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    linterOptions: {
      reportUnusedDisableDirectives: "error",
    },
    languageOptions: {
      globals: { ...globals.node },
    },
    plugins: {
      "moderno-hygiene": suppressionHygienePlugin,
    },
    rules: {
      // `tseslint.configs.recommended` disables `no-unreachable` assuming
      // `allowUnreachableCode: false` in tsconfig; enforce it directly in ESLint.
      "no-unreachable": "error",
      "moderno-hygiene/require-suppression-reason": "error",
    },
  },
  {
    // Library and registry code must not ship leftover debug logs.
    files: ["packages/*/src/**", "registry/**"],
    rules: {
      "no-console": "error",
    },
  },
  {
    // Focused files and functions ratchet for library source (CLAUDE.md).
    // Thresholds are set just above current worst cases so they only tighten:
    // - max-lines: 435 (packages/genui/src/react/simple-forms.tsx)
    // - max-lines-per-function: 165 (packages/core/src/machines/sortable-list/sortable-list.connect.ts)
    // - complexity: 25 (packages/lint/src/cli.ts:runCli)
    files: ["packages/*/src/**"],
    rules: {
      "max-lines": ["error", { max: 450, skipBlankLines: true, skipComments: true }],
      "max-lines-per-function": ["error", { max: 175, skipBlankLines: true, skipComments: true }],
      complexity: ["error", 26],
    },
  },
  {
    // CLI entrypoints write diagnostics and output to stdout/stderr by design.
    files: ["packages/lint/src/bin.ts", "packages/lint/src/cli.ts", "packages/mcp/src/bin.ts"],
    rules: {
      "no-console": "off",
    },
  },
  // The preset's rules name no files, so they would also reach the defineComponent()
  // files in packages/vue, which hold several components by design.
  ...vue.configs["flat/recommended"].map((config) => ({ ...config, files: ["**/*.vue"] })),
  ...svelte.configs.recommended,
  ...astro.configs.recommended,
  {
    files: ["**/*.vue", "**/*.svelte", "**/*.astro"],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
      globals: { ...globals.browser },
    },
  },
  {
    files: ["**/*.vue"],
    rules: {
      // Every docs example is named vue.vue and registry components have one-word
      // names like Cart. Both are imported by name, so they cannot clash with an
      // HTML element, which is what this rule guards against.
      "vue/multi-word-component-names": "off",
      "vue/no-unused-properties": [
        "error",
        { groups: ["props", "data", "computed", "methods", "setup"] },
      ],
      "vue/no-unused-emit-declarations": "error",
    },
  },
  {
    files: ["**/*.svelte"],
    rules: {
      // {#each items as _, index} must name the item, and {#each items, index}
      // needs a newer Svelte than the ^5.0.0 we support.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { varsIgnorePattern: "^_", argsIgnorePattern: "^_" },
      ],
      // {" "} is how a block keeps a leading space: Svelte trims a plain one, so
      // this rule's fix changes what renders.
      "svelte/no-useless-mustaches": "off",
    },
  },
  {
    // A section takes the props the generated App hands it without reading them:
    // `let {}: SectionProps = $props()` declares the type and nothing else.
    files: ["packages/svelte/playground/sections/*.svelte"],
    rules: {
      "no-empty-pattern": "off",
    },
  },
  {
    // Workflow scripts run inside Claude Code's Workflow runtime, which injects
    // these as free globals (see the workflow-authoring reference).
    files: [".claude/workflows/**/*.js"],
    languageOptions: {
      globals: {
        args: "readonly",
        agent: "readonly",
        phase: "readonly",
        log: "readonly",
        parallel: "readonly",
        pipeline: "readonly",
        workflow: "readonly",
        budget: "readonly",
      },
    },
  },
  {
    files: ["apps/docs/tests/e2e/**/*.spec.ts"],
    plugins: {
      "moderno-e2e": e2eSchemeLoopPlugin,
    },
    rules: {
      "moderno-e2e/scheme-loop-color-only": "error",
      "moderno-e2e/theme-loop-color-only": "error",
      "moderno-e2e/width-loop-layout-only": "error",
    },
  },
  prettier,
);
