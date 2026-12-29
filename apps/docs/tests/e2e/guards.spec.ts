/**
 * Non-pixel guards over the built docs.
 *
 * "Did the new page actually reach the navigation, in the right place?" is the
 * kind of question the docs build can get wrong silently. These assertions ask
 * it in text rather than pixels — which means they commit no artifact and can
 * never conflict between parallel branches.
 *
 * They read `dist/`, which the suite already requires.
 */
import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { allPages, distDir, previewPages } from "./pages.ts";

const srcDir = resolve(fileURLToPath(import.meta.url), "../../../src");
const LOCALES = ["en", "es"] as const;

interface SidebarRow {
  href: string;
  current: boolean;
}

/** The sidebar's rows, in document order, from a built page's HTML. */
function sidebarRows(html: string): SidebarRow[] {
  const aside = /<aside class="sidebar"[\s\S]*?<\/aside>/.exec(html)?.[0];
  if (!aside) return [];
  return [...aside.matchAll(/<a\s([^>]*)>/g)].map((m) => ({
    href: /href="([^"]*)"/.exec(m[1])?.[1] ?? "",
    current: m[1].includes('aria-current="page"'),
  }));
}

/** Slugs of a locale's docs pages, from the content collection's files. */
function contentSlugs(locale: string): string[] {
  return readdirSync(resolve(srcDir, "content/docs", locale))
    .filter((f) => /\.mdx?$/.test(f))
    .map((f) => f.replace(/\.mdx?$/, ""))
    .filter((slug) => slug !== "index")
    .sort();
}

/** Every file under `src/<dir>` whose name matches, as absolute paths. */
function sourceFiles(dir: string, name: RegExp): string[] {
  return (readdirSync(resolve(srcDir, dir), { recursive: true }) as string[])
    .filter((f) => name.test(basename(f)))
    .map((f) => resolve(srcDir, dir, f));
}

/** The opening tag of every island the built docs hydrate. */
function islandTags(): string[] {
  return previewPages().flatMap((p) => [
    ...(readFileSync(p.file, "utf8").match(/<astro-island\b[^>]*>/g) ?? []),
  ]);
}

/** React examples a page draws through `<StaticReact>`: they have no island on purpose. */
function staticReactExamples(): Set<string> {
  return new Set(
    sourceFiles("content/docs", /\.mdx$/).flatMap((page) => {
      const source = readFileSync(page, "utf8");
      return [...source.matchAll(/^import \{? ?(\w+) ?\}? from "([^"]+\/react\.tsx)";$/gm)]
        .filter((m) => source.includes(`<StaticReact component={${m[1]}}`))
        .map((m) => resolve(dirname(page), m[2]!));
    }),
  );
}

test.describe("built docs", () => {
  // Pure text assertions over the build: nothing here touches the rendered
  // page, only the HTML the build emitted and the sources it came from.

  for (const locale of LOCALES) {
    test(`sidebar lists every ${locale} docs page`, () => {
      const expected = contentSlugs(locale)
        .map((slug) => `/${locale}/${slug}`)
        .sort();
      expect(expected.length, `no ${locale} content pages found`).toBeGreaterThan(0);

      const pages = allPages().filter((p) => p.path.startsWith(`/${locale}/`));
      expect(pages.length, `no built ${locale} pages found`).toBeGreaterThan(0);

      let reference: string[] | undefined;
      for (const page of pages) {
        const rows = sidebarRows(readFileSync(page.file, "utf8"));
        expect(
          [...rows.map((r) => r.href)].sort(),
          `${page.path} sidebar does not list exactly the ${locale} docs pages`,
        ).toEqual(expected);

        // Every page of a locale renders the same list in the same order, so a
        // stray `order` on one page cannot reshuffle the nav for that page only.
        const order = rows.map((r) => r.href);
        reference ??= order;
        expect(order, `${page.path} orders the sidebar differently`).toEqual(reference);

        // The current page's own row is the one per-page state the sidebar has.
        const self = page.path.replace(/\/$/, "");
        const current = rows.filter((r) => r.current).map((r) => r.href);
        expect(current, `${page.path} marks the wrong sidebar row as current`).toEqual(
          expected.includes(self) ? [self] : [],
        );
      }
    });
  }

  test("every island is on a preview page", () => {
    // `pages.ts` derives its list from `<astro-island` markers in `dist/`, so a
    // demo whose page fails to hydrate drops out of the seam without a single
    // red test. This ties each source file to the island it should become.
    //
    // A Svelte island is found by its bundle, which Astro names after the file:
    // each is named after its component (`button/button.svelte`), never the
    // generic `svelte.svelte`, so the match stays one-to-one. Every React
    // example is called `react.tsx`, so it is found by its export instead
    // (`ToggleDemo`), which Astro writes on the island as `component-export`.
    const tags = islandTags();
    const hydrates = (bundle: string, exported?: string) =>
      tags.some(
        (tag) =>
          new RegExp(`component-url="[^"]*/${bundle}\\.[^"]*"`).test(tag) &&
          (!exported || tag.includes(`component-export="${exported}"`)),
      );

    const reactExamples = sourceFiles("examples", /^react\.tsx$/).map((file) => ({
      file,
      exported: /^export function (\w+)/m.exec(readFileSync(file, "utf8"))?.[1],
    }));
    const names = reactExamples.flatMap((r) => r.exported ?? []);
    expect(
      names.filter((name, i) => names.indexOf(name) !== i),
      "React examples that share an export name, so their islands look the same",
    ).toEqual([]);
    const hydratedReact = new Set(
      reactExamples
        .filter((r) => r.exported && hydrates("react", r.exported))
        .map((r) => dirname(r.file)),
    );

    // A `.svelte` file another island imports (`DemoTabs.svelte`, the tab
    // chrome the screen and Pricing demos share) is bundled into its parent's
    // chunk and never hydrates on its own, so it has no `component-url` to find;
    // it is covered through the island that mounts it.
    const svelteFiles = ["islands", "examples"].flatMap((dir) => sourceFiles(dir, /\.svelte$/));
    const children = new Set(
      svelteFiles.flatMap((file) =>
        [...readFileSync(file, "utf8").matchAll(/from\s+["'](\.{1,2}\/[^"']+\.svelte)["']/g)].map(
          (m) => resolve(dirname(file), m[1]!),
        ),
      ),
    );
    const svelteIslands = svelteFiles.filter((f) => !children.has(f));
    expect(svelteIslands.length, "no Svelte islands found").toBeGreaterThan(0);
    expect(hydratedReact.size, "no React islands found").toBeGreaterThan(0);

    // An example folder has one live demo. Once its React file is the island,
    // its Svelte file is only shown as source.
    const missingSvelte = svelteIslands.filter(
      (f) => !hydratedReact.has(dirname(f)) && !hydrates(basename(f, ".svelte")),
    );
    // A React example beside a Svelte one is covered by the line above. One with
    // no Svelte file has to hydrate itself, or be drawn by `<StaticReact>`.
    const svelteDirs = new Set(svelteFiles.map((f) => dirname(f)));
    const staticReact = staticReactExamples();
    const missingReact = reactExamples
      .map((r) => r.file)
      .filter(
        (f) => !svelteDirs.has(dirname(f)) && !hydratedReact.has(dirname(f)) && !staticReact.has(f),
      );
    expect(
      [...missingSvelte, ...missingReact].map((f) => relative(srcDir, f)).sort(),
      "islands that no preview page hydrates",
    ).toEqual([]);
  });

  test("the registry deploy serves registry.json, not the item.json it is generated from", () => {
    // `pnpm gen` expands each unit's `item.json` into `registry.json`; the CLI
    // reads only the latter, so the copy to `/r/` leaves the sources behind.
    const published = readdirSync(resolve(distDir, "r"), { recursive: true }) as string[];
    expect(published, "/r/ has no registry.json").toContain("registry.json");
    expect(published.filter((path) => basename(path) === "item.json")).toEqual([]);
  });
});

// The contrast suites run in both schemes, and would measure light twice if the
// page stopped following the reader's scheme.
for (const scheme of ["light", "dark"] as const) {
  test.describe(`built docs — ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test("follows the reader's colour scheme", async ({ page }) => {
      await page.goto(previewPages()[0]!.path);
      expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(
        scheme === "dark",
      );
    });
  });
}
