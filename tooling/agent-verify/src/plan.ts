/**
 * Pure verification planner for `pnpm agent:verify`.
 *
 * Scopes lint, typecheck, and Vitest runs to changed files where safe so
 * agents get an answer quickly. Stop hooks and pre-commit leave typecheck and
 * tests to `pnpm agent:verify` and CI, because they run far more often.
 */

export type VerifyMode = "full" | "changed" | "hook" | "staged";

export interface VerifyStep {
  name: string;
  cmd: string;
  args: string[];
}

const LINTABLE_EXT_RE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/;
const IGNORED_PATH_RE =
  /^(?:node_modules\/|apps\/docs\/public\/r\/|apps\/docs\/src\/generated\/|\.claude\/worktrees\/)|\/(?:dist|\.astro|\.svelte-kit|coverage)\//;
const LINT_CONFIG_RE = /^(?:eslint\.config\.[cm]?js|tooling\/eslint\/)/;
const GEN_TRIGGER_RE =
  /^(?:packages\/|registry\/|tooling\/|docs\/parity\/|apps\/docs\/src\/styles\/previews\/)/;
const DRIFT_TRIGGER_RE =
  /^(?:CLAUDE\.md|package\.json|eslint\.config\.js|tooling\/props-doc\/|apps\/docs\/src\/content\/docs\/en\/|registry\/blocks\/)/;
const FROZEN_TRIGGER_RE = /(?:vue|svelte|solid)/;
const VITEST_TEST_FILE_RE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const E2E_PATH_RE = /^apps\/docs\/tests\/e2e\//;
const DOCS_CODE_RE = /^apps\/docs\/(?:src|scripts)\/.*\.(?:astro|svelte|[cm]?[jt]sx?)$/;

const PACKAGE_TYPECHECKS: ReadonlyArray<{ match: RegExp; name: string; filter: string }> = [
  {
    match: /^packages\/react\//,
    name: "typecheck (@moderno-ui/react)",
    filter: "@moderno-ui/react",
  },
  {
    match: /^packages\/genui\//,
    name: "typecheck (@moderno-ui/genui)",
    filter: "@moderno-ui/genui",
  },
  { match: /^packages\/vue\//, name: "typecheck (@moderno-ui/vue)", filter: "@moderno-ui/vue" },
  {
    match: /^packages\/solid\//,
    name: "typecheck (@moderno-ui/solid)",
    filter: "@moderno-ui/solid",
  },
  {
    match: /^packages\/svelte\//,
    name: "typecheck (@moderno-ui/svelte)",
    filter: "@moderno-ui/svelte",
  },
  {
    match: DOCS_CODE_RE,
    name: "typecheck (@moderno-ui/docs)",
    filter: "@moderno-ui/docs",
  },
];

export function isLintableFile(relPath: string): boolean {
  return LINTABLE_EXT_RE.test(relPath) && !IGNORED_PATH_RE.test(relPath);
}

/**
 * Map changed files to targeted Vitest paths so `agent:verify` runs only the
 * affected suites in seconds instead of booting every workspace project.
 */
export function affectedTestTargets(changedFiles: readonly string[]): string[] {
  const targets = new Set<string>();

  for (const file of changedFiles) {
    if (IGNORED_PATH_RE.test(file) || E2E_PATH_RE.test(file)) continue;

    if (VITEST_TEST_FILE_RE.test(file)) {
      targets.add(file);
      continue;
    }

    if (file === "eslint.config.js") {
      targets.add("packages/lint/test/eslint-hygiene.test.ts");
      targets.add("packages/lint/test/e2e-scheme-loop.test.ts");
      continue;
    }

    if (file.startsWith("tooling/eslint/")) {
      targets.add("packages/lint/test/e2e-scheme-loop.test.ts");
      continue;
    }

    const toolingMatch = /^tooling\/([^/]+)\//.exec(file);
    if (toolingMatch) {
      targets.add(`tooling/${toolingMatch[1]}/test`);
      continue;
    }

    const pkgMatch = /^packages\/([^/]+)\/src\//.exec(file);
    if (pkgMatch) {
      targets.add(`packages/${pkgMatch[1]}/test`);
      continue;
    }

    const docsSrcMatch = /^apps\/docs\/(src\/[^/]+|scripts)\//.exec(file);
    if (docsSrcMatch && !file.startsWith("apps/docs/src/content/")) {
      targets.add(`apps/docs/${docsSrcMatch[1]}`);
    }
  }

  return [...targets].sort();
}

function addTypecheckSteps(
  steps: VerifyStep[],
  changedFiles: readonly string[],
  mode: VerifyMode,
): void {
  if (mode === "staged" || mode === "hook") return;
  if (mode === "full") {
    steps.push({ name: "typecheck", cmd: "pnpm", args: ["typecheck"] });
    return;
  }

  const touchedSharedCore = changedFiles.some((f) =>
    /^(?:tsconfig\.json|packages\/(?:core|css|charts-core|lint-core)\/)/.test(f),
  );
  if (touchedSharedCore) {
    steps.push({ name: "typecheck", cmd: "pnpm", args: ["typecheck"] });
    return;
  }

  const touchedRootTs = changedFiles.some((f) =>
    /^(?:packages\/(?:lint|mcp)\/|tooling\/|vitest\.config\.ts)/.test(f),
  );
  if (touchedRootTs) {
    steps.push({
      name: "typecheck (root)",
      cmd: "pnpm",
      args: ["exec", "tsc", "--noEmit", "-p", "tsconfig.json"],
    });
  }

  for (const pkg of PACKAGE_TYPECHECKS) {
    if (changedFiles.some((f) => pkg.match.test(f))) {
      steps.push({
        name: pkg.name,
        cmd: "pnpm",
        args: ["--filter", pkg.filter, "typecheck"],
      });
    }
  }
}

export function buildVerifyPlan(changedFiles: readonly string[], mode: VerifyMode): VerifyStep[] {
  const steps: VerifyStep[] = [];

  // First, so a port to a frozen framework is rejected before anything slow runs.
  if (mode !== "staged" || changedFiles.some((f) => FROZEN_TRIGGER_RE.test(f))) {
    steps.push({ name: "check:react-first", cmd: "pnpm", args: ["check:react-first"] });
  }

  const lintFiles = changedFiles.filter(isLintableFile);
  const touchedLintConfig = changedFiles.some((f) => LINT_CONFIG_RE.test(f));

  if (mode === "full" || (touchedLintConfig && mode !== "hook")) {
    steps.push({ name: "lint", cmd: "pnpm", args: ["lint"] });
  } else if (lintFiles.length > 0) {
    steps.push({ name: "lint (changed)", cmd: "pnpm", args: ["exec", "eslint", ...lintFiles] });
  }

  if (mode === "staged" && changedFiles.length > 0) {
    steps.push({
      name: "format (staged)",
      cmd: "pnpm",
      args: ["exec", "prettier", "--check", "--ignore-unknown", ...changedFiles],
    });
  }

  if (mode !== "staged" || changedFiles.some((f) => GEN_TRIGGER_RE.test(f))) {
    steps.push({ name: "gen --check", cmd: "pnpm", args: ["gen", "--check"] });
  }

  const touchedDocs = changedFiles.some((f) => f.startsWith("apps/docs/"));
  if (mode !== "staged" || touchedDocs) {
    steps.push({ name: "docs:parity", cmd: "pnpm", args: ["docs:parity"] });
    steps.push({ name: "docs:simplicity", cmd: "pnpm", args: ["docs:simplicity"] });
  }

  if (mode !== "staged" || changedFiles.some((f) => DRIFT_TRIGGER_RE.test(f))) {
    steps.push({ name: "agent:check-drift", cmd: "pnpm", args: ["agent:check-drift"] });
  }

  addTypecheckSteps(steps, changedFiles, mode);

  if (mode === "full") {
    steps.push({ name: "test", cmd: "pnpm", args: ["test"] });
  } else if (mode === "changed") {
    const targets = affectedTestTargets(changedFiles);
    if (targets.length > 0) {
      steps.push({
        name: "tests (affected)",
        cmd: "pnpm",
        args: ["vitest", "run", ...targets, "--passWithNoTests"],
      });
    }
  }

  return steps;
}
