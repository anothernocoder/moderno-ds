import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The preset resets Tailwind's container scale to `sm`, `md` and `lg`
 * (ADR-0005), so `max-w-3xl` or `@xl:` compiles to nothing: the layout it was
 * meant to cap runs edge to edge, with no error anywhere. A registry source
 * that uses one fails here.
 */

const registryDir = fileURLToPath(new URL("../../../registry/", import.meta.url));
const REMOVED_STEP = /(?:\b(?:max-w|min-w|w|basis|columns)-|@(?:max-|min-)?)(?:\d?xs|\d?xl)\b/g;

const sources = readdirSync(registryDir, { recursive: true, encoding: "utf8" }).filter((path) =>
  /\.(tsx|vue|svelte)$/.test(path),
);

describe("registry container widths", () => {
  it("matches the removed steps and nothing else", () => {
    const sample = "max-w-3xl @xl:flex w-xs max-w-lg max-w-256 @lg:flex rounded-xl text-heading";
    expect(sample.match(REMOVED_STEP)).toEqual(["max-w-3xl", "@xl", "w-xs"]);
  });

  it("uses only the container steps the preset keeps", () => {
    expect(sources.length).toBeGreaterThan(0);
    const dead = sources.flatMap((path) =>
      [...readFileSync(`${registryDir}${path}`, "utf8").matchAll(REMOVED_STEP)].map(
        ([utility]) => `${path}: ${utility}`,
      ),
    );
    expect(dead).toEqual([]);
  });
});
