import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const eslint = new ESLint({ cwd: repoRoot });

async function ruleMessages(code: string) {
  const [result] = await eslint.lintText(code, {
    filePath: "apps/docs/tests/e2e/example.spec.ts",
  });
  return (result?.messages ?? []).filter((m) => m.ruleId === "moderno-e2e/scheme-loop-color-only");
}

describe("eslint.config.js — moderno-e2e/scheme-loop-color-only", () => {
  it("rejects scheme-independent ARIA, state, and geometry tests inside light/dark loops", async () => {
    const messages = await ruleMessages(
      `import { expect, test } from "@playwright/test";\n` +
        `for (const scheme of ["light", "dark"] as const) {\n` +
        `  test.describe(\`example — \${scheme}\`, () => {\n` +
        `    test.use({ colorScheme: scheme });\n` +
        `    test("names the switch", async ({ page }) => {\n` +
        `      await expect(page.getByRole("switch")).toHaveAccessibleName("Email");\n` +
        `    });\n` +
        `  });\n` +
        `}\n`,
    );
    expect(messages).toHaveLength(1);
    expect(messages[0]?.message).toContain("either scheme");
  });

  it("rejects tests that only read non-colour styles such as cursor or textDecorationLine", async () => {
    const messages = await ruleMessages(
      `import { expect, test } from "@playwright/test";\n` +
        `for (const scheme of ["light", "dark"] as const) {\n` +
        `  test.describe(\`example — \${scheme}\`, () => {\n` +
        `    test.use({ colorScheme: scheme });\n` +
        `    test("keeps a disabled link out of reach", async ({ page }) => {\n` +
        `      const style = await page.locator("a").evaluate((el) => ({\n` +
        `        decoration: getComputedStyle(el).textDecorationLine,\n` +
        `        cursor: getComputedStyle(el).cursor,\n` +
        `      }));\n` +
        `      expect(style.decoration).toBe("none");\n` +
        `    });\n` +
        `  });\n` +
        `}\n`,
    );
    expect(messages).toHaveLength(1);
  });

  it("rejects an empty light/dark loop with no tests inside", async () => {
    const messages = await ruleMessages(
      `import { test } from "@playwright/test";\n` +
        `for (const scheme of ["light", "dark"] as const) {\n` +
        `  test.describe(\`example — \${scheme}\`, () => {\n` +
        `    test.use({ colorScheme: scheme });\n` +
        `  });\n` +
        `}\n`,
    );
    expect(messages).toHaveLength(1);
    expect(messages[0]?.message).toContain("empty color-scheme loop");
  });

  it("allows contrast tests that delegate to a same-file canvas helper", async () => {
    const messages = await ruleMessages(
      `import { expect, test } from "@playwright/test";\n` +
        `function measureContrast(color: string) {\n` +
        `  const ctx = document.createElement("canvas").getContext("2d")!;\n` +
        `  ctx.fillStyle = color;\n` +
        `  return ctx.getImageData(0, 0, 1, 1).data;\n` +
        `}\n` +
        `for (const scheme of ["light", "dark"] as const) {\n` +
        `  test.describe(\`example — \${scheme}\`, () => {\n` +
        `    test.use({ colorScheme: scheme });\n` +
        `    test("clears AA contrast", async ({ page }) => {\n` +
        `      expect(measureContrast("red")).toBeDefined();\n` +
        `      await page.goto("/en/button/");\n` +
        `    });\n` +
        `  });\n` +
        `}\n`,
    );
    expect(messages).toEqual([]);
  });

  it("allows hover and focus-visible style checks and dark-class checks inside light/dark loops", async () => {
    const messages = await ruleMessages(
      `import { expect, test } from "@playwright/test";\n` +
        `for (const scheme of ["light", "dark"] as const) {\n` +
        `  test.describe(\`example — \${scheme}\`, () => {\n` +
        `    test.use({ colorScheme: scheme });\n` +
        `    test("shows hover and focus-visible", async ({ page }) => {\n` +
        `      const bg = await page.locator("button").evaluate((el) => getComputedStyle(el).backgroundColor);\n` +
        `      expect(bg).toBeTruthy();\n` +
        `    });\n` +
        `    test("follows the reader colour scheme", async ({ page }) => {\n` +
        `      expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(scheme === "dark");\n` +
        `    });\n` +
        `  });\n` +
        `}\n`,
    );
    expect(messages).toEqual([]);
  });

  it("allows scheme-independent tests outside the scheme loop", async () => {
    const messages = await ruleMessages(
      `import { expect, test } from "@playwright/test";\n` +
        `test.describe("example — either scheme", () => {\n` +
        `  test("names the switch", async ({ page }) => {\n` +
        `    await expect(page.getByRole("switch")).toHaveAccessibleName("Email");\n` +
        `  });\n` +
        `});\n`,
    );
    expect(messages).toEqual([]);
  });
});
