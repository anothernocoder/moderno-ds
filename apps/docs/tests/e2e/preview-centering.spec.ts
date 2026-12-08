/**
 * Preview centering guard (CLAUDE.md "Center the component in the Preview").
 *
 * Derives every component docs page from the generated registries
 * (`tooling/props-doc/src/components.generated.ts` and `registry/registry.json`,
 * both written by `pnpm gen`) and asserts that every centered Preview/Example
 * stage (`.preview-panel--demo[data-layout="center"]`) centres its rendered
 * content both horizontally and vertically within tolerance.
 *
 * Runs once (either scheme): dark mode changes colours only
 * (`packages/css/test/dark-geometry.test.ts`).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { AGENT_COMPONENTS } from "../../../../tooling/props-doc/src/components.generated.ts";
import { distDir } from "./pages.ts";

const repoRoot = resolve(fileURLToPath(import.meta.url), "../../../../..");
const registryPath = resolve(repoRoot, "registry/registry.json");

/** Tolerance in px for horizontal and vertical centering symmetry. */
const CENTER_TOLERANCE_PX = 4;

interface RegistryJson {
  items: Array<{ name: string; type: string }>;
}

/**
 * Derive every unique component / block / screen / flow docs slug from the
 * generated registries, keeping only built `/en/<slug>/` pages that mount at
 * least one centered `<Preview>` (`data-layout="center"`).
 */
function centeredComponentPages(): Array<{ slug: string; path: string }> {
  const slugs = new Set<string>();

  for (const component of AGENT_COMPONENTS) {
    slugs.add(component.slug);
  }

  const registry = JSON.parse(readFileSync(registryPath, "utf8")) as RegistryJson;
  for (const item of registry.items) {
    if (
      item.type === "registry:component" ||
      item.type === "registry:block" ||
      item.type === "registry:screen" ||
      item.type === "registry:flow"
    ) {
      slugs.add(item.name.replace(/-(?:react|vue|svelte|solid)$/, ""));
    }
  }

  const pages: Array<{ slug: string; path: string }> = [];
  for (const slug of [...slugs].sort()) {
    const htmlPath = resolve(distDir, "en", slug, "index.html");
    if (!existsSync(htmlPath)) continue;
    const html = readFileSync(htmlPath, "utf8");
    if (html.includes('data-layout="center"')) {
      pages.push({ slug, path: `/en/${slug}/` });
    }
  }
  return pages;
}

const PAGES = centeredComponentPages();

test.describe("preview centering — either scheme", () => {
  test("derives component docs pages from the generated registries", () => {
    expect(
      PAGES.length,
      "expected centered component pages from generated registries",
    ).toBeGreaterThanOrEqual(45);
  });

  for (const { slug, path } of PAGES) {
    test(`${slug} centres every Preview and Example horizontally and vertically`, async ({
      page,
    }) => {
      await page.goto(path, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready.then(() => true));

      const panels = page.locator('.preview-panel--demo[data-layout="center"]');
      const count = await panels.count();
      expect(count, `${slug}: expected at least one centered preview panel`).toBeGreaterThan(0);

      for (let i = 0; i < count; i++) {
        const panel = panels.nth(i);
        await panel.scrollIntoViewIfNeeded();
        const islands = panel.locator("astro-island");
        if ((await islands.count()) > 0) {
          await panel.locator("astro-island:not([ssr])").first().waitFor({ state: "attached" });
        }
      }

      const measurements = await panels.evaluateAll((panelEls) =>
        panelEls.map((panel, index) => {
          const panelRect = panel.getBoundingClientRect();

          // Collect visible direct content items inside the stage, unwrapping
          // `display: contents` wrappers like `<astro-island>` and stretched
          // `.demo-row` layout wrappers so we measure the actual components.
          const collectItems = (container: Element): Element[] => {
            const out: Element[] = [];
            for (const child of container.children) {
              const style = getComputedStyle(child);
              if (style.display === "none" || style.visibility === "hidden") continue;
              if (child.classList.contains("sr-only")) continue;
              if (style.position === "fixed" || style.position === "absolute") continue;
              if (style.display === "contents" || child.classList.contains("demo-row")) {
                out.push(...collectItems(child));
              } else {
                const rect = child.getBoundingClientRect();
                if (rect.width > 0 && rect.height > 0) {
                  out.push(child);
                }
              }
            }
            return out;
          };

          const items = collectItems(panel);
          if (items.length === 0) {
            return { index, empty: true, dx: Infinity, dy: Infinity };
          }

          const rects = items.map((el) => el.getBoundingClientRect());
          const left = Math.min(...rects.map((r) => r.left));
          const right = Math.max(...rects.map((r) => r.right));
          const top = Math.min(...rects.map((r) => r.top));
          const bottom = Math.max(...rects.map((r) => r.bottom));

          const leftGap = left - panelRect.left;
          const rightGap = panelRect.right - right;
          const topGap = top - panelRect.top;
          const bottomGap = panelRect.bottom - bottom;

          return {
            index,
            empty: false,
            dx: leftGap - rightGap,
            dy: topGap - bottomGap,
          };
        }),
      );

      for (const m of measurements) {
        expect(m.empty, `${slug} preview #${m.index + 1}: rendered no visible content`).toBe(false);
        expect(
          Math.abs(m.dx),
          `${slug} preview #${m.index + 1}: off-centre horizontally by ${m.dx.toFixed(1)}px`,
        ).toBeLessThanOrEqual(CENTER_TOLERANCE_PX);
        expect(
          Math.abs(m.dy),
          `${slug} preview #${m.index + 1}: off-centre vertically by ${m.dy.toFixed(1)}px`,
        ).toBeLessThanOrEqual(CENTER_TOLERANCE_PX);
      }
    });
  }
});
