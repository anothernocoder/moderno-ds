import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Guard over `packages/{react,vue,solid,svelte}/src`:
 *
 * Shared logic belongs in `@moderno-ui/core` (`CLAUDE.md` "Write clean,
 * scalable library code") — framework packages only bind it. This suite fails
 * when:
 *
 * 1. A pure helper function or `UPPER_CASE` data constant is copied into 3+
 *    framework packages instead of living in `packages/core/src/recipes/`.
 * 2. A framework file re-implements core-owned helpers inline (such as Ark
 *    Color hexa/hsba conversion for ColorPicker, AngleSlider's PageUp/PageDown
 *    key map, or Drawer's scope attribute object).
 * 3. Identical inline SVG `<path d="...">` geometry is copied into 3+
 *    framework packages instead of living in `packages/core/src/recipes/`
 *    (like `sortableListGripIcon`).
 */

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const FRAMEWORKS = ["react", "vue", "solid", "svelte"] as const;
type Framework = (typeof FRAMEWORKS)[number];

export interface FrameworkSource {
  framework: Framework;
  path: string;
  content: string;
}

function readFrameworkSources(): FrameworkSource[] {
  const sources: FrameworkSource[] = [];
  for (const framework of FRAMEWORKS) {
    const dir = join(repoRoot, "packages", framework, "src");
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      if (entry.name === "index.ts") continue;
      if (!/\.(tsx?|svelte)$/.test(entry.name)) continue;
      sources.push({
        framework,
        path: `packages/${framework}/src/${entry.name}`,
        content: readFileSync(join(dir, entry.name), "utf8"),
      });
    }
  }
  return sources;
}

function scriptOf(source: FrameworkSource): string | null {
  if (!source.path.endsWith(".svelte")) return source.content;
  const match = /<script[^>]*>([\s\S]*?)<\/script>/.exec(source.content);
  return match ? match[1]! : null;
}

function isFrameworkBindingCode(text: string): boolean {
  return (
    /\b(createElement|defineComponent|useContext|inject|provide|setContext|getContext)\s*\(/.test(
      text,
    ) ||
    /\bh\s*\(/.test(text) ||
    /<[A-Z][A-Za-z0-9.]*[\s/>]/.test(text) ||
    /<[a-z]+[\s>]/.test(text)
  );
}

/**
 * Pure helper functions and `UPPER_CASE` data constants defined in 3+
 * framework packages instead of `@moderno-ui/core`.
 */
export function findFrameworkHelperDuplicates(sources: readonly FrameworkSource[]): string[] {
  const byName = new Map<string, Array<{ framework: Framework; path: string }>>();

  const record = (name: string, framework: Framework, path: string) => {
    const list = byName.get(name) ?? [];
    list.push({ framework, path });
    byName.set(name, list);
  };

  for (const source of sources) {
    const script = scriptOf(source);
    if (!script) continue;
    const isTsx = source.path.endsWith(".tsx");
    const sf = ts.createSourceFile(
      source.path,
      script,
      ts.ScriptTarget.Latest,
      true,
      isTsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );

    for (const stmt of sf.statements) {
      if (ts.isFunctionDeclaration(stmt) && stmt.name) {
        const name = stmt.name.text;
        if (/^[A-Z]/.test(name) || /^(use|create)[A-Z]/.test(name)) continue;
        if (isFrameworkBindingCode(stmt.getText(sf))) continue;
        record(name, source.framework, source.path);
        continue;
      }

      if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
          const name = decl.name.text;
          const initText = decl.initializer.getText(sf);

          if (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer)) {
            if (/^[A-Z]/.test(name) || /^(use|create)[A-Z]/.test(name)) continue;
            if (isFrameworkBindingCode(initText)) continue;
            record(name, source.framework, source.path);
            continue;
          }

          if (/^[A-Z][A-Z0-9_]+$/.test(name)) {
            if (/\bSymbol\s*\(/.test(initText)) continue;
            record(name, source.framework, source.path);
          }
        }
      }
    }
  }

  const issues: string[] = [];
  for (const [name, entries] of [...byName.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const frameworks = new Set(entries.map((e) => e.framework));
    if (frameworks.size >= 3) {
      const files = entries.map((e) => e.path).join(", ");
      issues.push(
        `\`${name}\` is duplicated across ${frameworks.size} frameworks (${files}) — move it to packages/core/src/recipes/<slug>.ts`,
      );
    }
  }
  return issues;
}

const CORE_OWNED_PATTERNS: ReadonlyArray<{ pattern: RegExp; guidance: string }> = [
  {
    pattern: /\.toString\(\s*["']hexa["']\s*\)|\.toFormat\(\s*["']hsba["']\s*\)/,
    guidance:
      "use formatHexColor / toColorPickerColor / resolveControlledColor from @moderno-ui/core instead of converting Ark Color values in framework bindings",
  },
  {
    pattern: /\{\s*PageUp\s*:\s*1\s*,\s*PageDown\s*:\s*-1\s*\}/,
    guidance: "use angleSliderPageDirection from @moderno-ui/core instead of redefining PAGE_KEYS",
  },
  {
    pattern: /\{\s*["']data-scope["']\s*:\s*["']drawer["']\s*\}/,
    guidance: "use DRAWER_SCOPE from @moderno-ui/core instead of redefining it in framework code",
  },
];

/** Direct framework-local re-implementations of core-owned helpers. */
export function findForbiddenFrameworkPatterns(sources: readonly FrameworkSource[]): string[] {
  const issues: string[] = [];
  for (const source of sources) {
    const script = scriptOf(source);
    if (!script) continue;
    for (const { pattern, guidance } of CORE_OWNED_PATTERNS) {
      if (pattern.test(script)) {
        issues.push(`${source.path}: ${guidance}`);
      }
    }
  }
  return issues;
}

const SVG_PATH_ATTR = /<path\b[^>]*\bd=["']([^"']+)["']/g;
const VUE_SVG_PATH = /\bh\(\s*["']path["']\s*,\s*\{[^}]*\bd\s*:\s*["']([^"']+)["']/g;

/** Inline SVG `<path d="...">` literals copied into 3+ framework packages. */
export function findDuplicatedFrameworkSvgPaths(sources: readonly FrameworkSource[]): string[] {
  const byPath = new Map<string, Array<{ framework: Framework; path: string }>>();

  const record = (d: string, framework: Framework, filePath: string) => {
    const list = byPath.get(d) ?? [];
    if (!list.some((entry) => entry.path === filePath)) {
      list.push({ framework, path: filePath });
      byPath.set(d, list);
    }
  };

  for (const source of sources) {
    for (const pattern of [SVG_PATH_ATTR, VUE_SVG_PATH]) {
      for (const match of source.content.matchAll(pattern)) {
        const d = match[1]!.trim();
        if (d.length > 0) record(d, source.framework, source.path);
      }
    }
  }

  const issues: string[] = [];
  for (const [d, entries] of [...byPath.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const frameworks = new Set(entries.map((entry) => entry.framework));
    if (frameworks.size >= 3) {
      const files = entries.map((entry) => entry.path).join(", ");
      issues.push(
        `SVG path \`${d}\` is duplicated across ${frameworks.size} frameworks (${files}) — define icon geometry once in packages/core/src/recipes/<slug>.ts`,
      );
    }
  }
  return issues;
}

describe("framework packages — shared helpers live in @moderno-ui/core", () => {
  const sources = readFrameworkSources();

  it("duplicates no pure helper function or data constant across 3+ frameworks", () => {
    expect(findFrameworkHelperDuplicates(sources)).toEqual([]);
  });

  it("does not re-implement core-owned ColorPicker, AngleSlider, or Drawer helpers inline", () => {
    expect(findForbiddenFrameworkPatterns(sources)).toEqual([]);
  });

  it("duplicates no inline SVG path geometry across 3+ frameworks", () => {
    expect(findDuplicatedFrameworkSvgPaths(sources)).toEqual([]);
  });
});

describe("framework-helpers guard itself, over synthetic fixtures", () => {
  it("catches a pure helper copied across 3+ framework packages", () => {
    const fixtures: FrameworkSource[] = [
      {
        framework: "react",
        path: "packages/react/src/demo.tsx",
        content: `function hexOf(c: string) { return c.toUpperCase(); }`,
      },
      {
        framework: "vue",
        path: "packages/vue/src/demo.ts",
        content: `function hexOf(c: string) { return c.toUpperCase(); }`,
      },
      {
        framework: "solid",
        path: "packages/solid/src/demo.tsx",
        content: `function hexOf(c: string) { return c.toUpperCase(); }`,
      },
    ];
    const issues = findFrameworkHelperDuplicates(fixtures);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain("hexOf");
    expect(issues[0]).toContain("packages/core/src/recipes/");
  });

  it("catches inline re-implementations of ColorPicker, AngleSlider, and Drawer core helpers", () => {
    const fixtures: FrameworkSource[] = [
      {
        framework: "react",
        path: "packages/react/src/color-picker.tsx",
        content: `const hex = color.toString("hexa"); const c = parseColor(hex).toFormat("hsba");`,
      },
      {
        framework: "vue",
        path: "packages/vue/src/angle-slider.ts",
        content: `const PAGE_KEYS = { PageUp: 1, PageDown: -1 };`,
      },
      {
        framework: "solid",
        path: "packages/solid/src/drawer.tsx",
        content: `const DRAWER_SCOPE = { "data-scope": "drawer" } as const;`,
      },
    ];
    const issues = findForbiddenFrameworkPatterns(fixtures);
    expect(issues).toHaveLength(3);
    expect(issues[0]).toContain("formatHexColor");
    expect(issues[1]).toContain("angleSliderPageDirection");
    expect(issues[2]).toContain("DRAWER_SCOPE");
  });

  it("allows framework-specific hooks, Symbol injection keys, and component wrappers", () => {
    const fixtures: FrameworkSource[] = [
      {
        framework: "react",
        path: "packages/react/src/demo.tsx",
        content: `function useDemo() { return useContext(Ctx); }\nfunction wrap(P: any) { return createElement(P); }`,
      },
      {
        framework: "vue",
        path: "packages/vue/src/demo.ts",
        content: `const KEY = Symbol("Demo");\nfunction useDemo() { return inject(KEY); }\nfunction wrap(P: any) { return defineComponent(() => () => h(P)); }`,
      },
      {
        framework: "solid",
        path: "packages/solid/src/demo.tsx",
        content: `function useDemo() { return useContext(Ctx); }\nfunction wrap(P: any) { return <P />; }`,
      },
    ];
    expect(findFrameworkHelperDuplicates(fixtures)).toEqual([]);
  });

  it("catches inline SVG path geometry copied across 3+ framework packages", () => {
    const fixtures: FrameworkSource[] = [
      {
        framework: "react",
        path: "packages/react/src/demo.tsx",
        content: `const Icon = () => <svg><path d="M18 6 6 18" /></svg>;`,
      },
      {
        framework: "vue",
        path: "packages/vue/src/demo.ts",
        content: `const icon = () => h("svg", [h("path", { d: "M18 6 6 18" })]);`,
      },
      {
        framework: "svelte",
        path: "packages/svelte/src/Demo.svelte",
        content: `<svg><path d="M18 6 6 18" /></svg>`,
      },
    ];
    const issues = findDuplicatedFrameworkSvgPaths(fixtures);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain("M18 6 6 18");
    expect(issues[0]).toContain("packages/core/src/recipes/");
  });
});
