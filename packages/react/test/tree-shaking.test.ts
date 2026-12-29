import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import { describe, expect, it } from "vitest";

/**
 * Importing one component must not ship the others. This bundles the built
 * package (`dist`, so run `pnpm -r build` first) the way an app does. Rolldown
 * because it is what Vite 8 ships, and it keeps any top-level object spread or
 * call it cannot prove pure.
 */
const ENTRY = fileURLToPath(new URL("./tree-shaking-entry.js", import.meta.url));

/** Recipe, wrapper and `cva`: what Moderno may add on top of Ark. */
const MODERNO_BUDGET_BYTES = 1_000;

async function bundle(code: string): Promise<{ modules: string[]; gzipBytes: number }> {
  const build = await rolldown({
    input: ENTRY,
    external: [/^react(-dom)?($|\/)/],
    plugins: [
      {
        name: "virtual-entry",
        resolveId: (id) => (id === ENTRY ? id : null),
        load: (id) => (id === ENTRY ? code : null),
      },
    ],
  });
  const { output } = await build.generate({ format: "esm", minify: true });
  await build.close();
  const [chunk] = output;
  const modules = Object.entries(chunk.modules)
    .filter(([id, module]) => id !== ENTRY && module.renderedLength > 0)
    .map(([id]) => id);
  return { modules, gzipBytes: gzipSync(chunk.code).length };
}

/** The `dist` files of Moderno's own packages, like `core/recipes/toggle.js`. */
function modernoFiles(modules: string[]): string[] {
  return modules
    .map((id) => /\/packages\/([^/]+)\/dist\/(.+)$/.exec(id))
    .flatMap((match) => (match ? [`${match[1]}/${match[2]}`] : []))
    .sort();
}

describe("importing one component from @moderno-ui/react", () => {
  it("ships only that component, its recipe and cva", async () => {
    const { modules } = await bundle(
      `import { Toggle } from "@moderno-ui/react"; console.log(Toggle);`,
    );

    expect(modernoFiles(modules)).toEqual([
      "core/cva.js",
      "core/recipes/toggle.js",
      "react/toggle.js",
    ]);
    const unrelated = /@zag-js\/(date-picker|combobox|carousel|color-picker|splitter)\//;
    expect(modules.filter((id) => unrelated.test(id))).toEqual([]);
  });

  it("costs about the same as the Ark component it wraps", async () => {
    const [moderno, ark] = await Promise.all([
      bundle(`import { Toggle } from "@moderno-ui/react"; console.log(Toggle);`),
      bundle(`import { Toggle } from "@ark-ui/react/toggle"; console.log(Toggle);`),
    ]);

    expect(moderno.gzipBytes).toBeLessThan(ark.gzipBytes + MODERNO_BUDGET_BYTES);
  });

  it("ships no Ark or Zag code with a component that uses none", async () => {
    const { modules } = await bundle(
      `import { Button } from "@moderno-ui/react"; console.log(Button);`,
    );

    expect(modules.filter((id) => /@(ark-ui|zag-js)\//.test(id))).toEqual([]);
  });
});
