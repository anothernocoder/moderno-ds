import { describe, expect, it } from "vitest";
import { affectedTestTargets, buildVerifyPlan, isLintableFile } from "../src/plan.ts";

describe("tooling/agent-verify — verify plan", () => {
  it("scopes changed-mode lint, typecheck, and vitest to the touched files", () => {
    const steps = buildVerifyPlan(["packages/react/src/button.tsx"], "changed");
    const names = steps.map((s) => s.name);

    expect(names).toEqual([
      "check:react-first",
      "lint (changed)",
      "gen --check",
      "docs:parity",
      "docs:simplicity",
      "agent:check-drift",
      "typecheck (@moderno-ui/react)",
      "tests (affected)",
    ]);
    expect(steps[1]?.args).toEqual(["exec", "eslint", "packages/react/src/button.tsx"]);
    expect(steps.at(-1)?.args).toEqual([
      "vitest",
      "run",
      "packages/react/test",
      "--passWithNoTests",
    ]);
  });

  it("escalates to full lint when eslint config changes and full typecheck when core changes", () => {
    const steps = buildVerifyPlan(
      ["eslint.config.js", "packages/core/src/recipes/button.ts"],
      "changed",
    );
    const names = steps.map((s) => s.name);

    expect(names).toContain("lint");
    expect(names).toContain("typecheck");
  });

  it("keeps the Stop hook to quick checks, even when core or the eslint config changes", () => {
    const steps = buildVerifyPlan(
      ["eslint.config.js", "packages/core/src/recipes/button.ts"],
      "hook",
    );

    expect(steps.map((s) => s.name)).toEqual([
      "check:react-first",
      "lint (changed)",
      "gen --check",
      "docs:parity",
      "docs:simplicity",
      "agent:check-drift",
    ]);
  });

  it("keeps staged pre-commit mode fast and skips typecheck and vitest", () => {
    const steps = buildVerifyPlan(["apps/docs/src/content/docs/en/button.mdx"], "staged");
    const names = steps.map((s) => s.name);

    expect(names).toEqual([
      "format (staged)",
      "docs:parity",
      "docs:simplicity",
      "agent:check-drift",
    ]);
    expect(names.some((n) => n.startsWith("typecheck"))).toBe(false);
    expect(names.some((n) => n.startsWith("test"))).toBe(false);
  });

  it("checks frozen frameworks in pre-commit only when a staged file names one", () => {
    const names = (file: string) => buildVerifyPlan([file], "staged").map((s) => s.name);

    expect(names("packages/vue/src/tour.ts")).toContain("check:react-first");
    expect(names("packages/react/src/tour.tsx")).not.toContain("check:react-first");
  });

  it("excludes Playwright e2e specs from vitest targets while still linting them", () => {
    const steps = buildVerifyPlan(["apps/docs/tests/e2e/preview-centering.spec.ts"], "changed");
    const names = steps.map((s) => s.name);

    expect(names).toContain("lint (changed)");
    expect(names).not.toContain("tests (affected)");
  });

  it("maps tooling and eslint edits to their targeted test suites", () => {
    expect(
      affectedTestTargets([
        "tooling/eslint/e2e-scheme-loop.js",
        "tooling/ci-guards/src/tests-changed.ts",
        "apps/docs/src/i18n/simplicity.ts",
      ]),
    ).toEqual([
      "apps/docs/src/i18n",
      "packages/lint/test/e2e-scheme-loop.test.ts",
      "tooling/ci-guards/test",
    ]);
  });

  it("filters out generated and non-code files from eslint targets", () => {
    expect(isLintableFile("packages/core/src/index.ts")).toBe(true);
    expect(isLintableFile("apps/docs/src/generated/props/Button.json")).toBe(false);
    expect(isLintableFile("apps/docs/src/content/docs/en/button.mdx")).toBe(false);
  });
});
