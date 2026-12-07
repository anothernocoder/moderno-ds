/**
 * Regressions found by the exhaustive check in `formal/consumer-edits.ts`
 * (`.claude/skills/verify-cli-consumer-edits`): a consumer's edits survive
 * `add` of an item that depends on the edited one, and an `update` that keeps
 * one edited file still records the files it did rewrite.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readManifest } from "../src/manifest.ts";
import { addItem, updateItem } from "../src/operations.ts";
import { createRegistry } from "../src/registry.ts";

/** A `button` primitive, a `hero` block that depends on it, and a two-file `kit`. */
async function publish(dir: string, version: string) {
  await mkdir(join(dir, "files"), { recursive: true });
  const files = ["button.tsx", "hero.tsx", "kit-a.txt", "kit-b.txt"];
  for (const f of files) await writeFile(join(dir, "files", f), `${f} v${version}\n`);
  const file = (name: string, target: string) => ({
    path: `files/${name}`,
    type: "registry:file",
    target,
  });
  await writeFile(
    join(dir, "registry.json"),
    JSON.stringify({
      name: "fixture",
      items: [
        {
          name: "button",
          type: "registry:component",
          version,
          files: [file("button.tsx", "src/ui/button.tsx")],
        },
        {
          name: "hero",
          type: "registry:block",
          version,
          registryDependencies: ["button"],
          files: [file("hero.tsx", "src/blocks/hero.tsx")],
        },
        {
          name: "kit",
          type: "registry:component",
          version,
          files: [file("kit-a.txt", "src/kit/a.txt"), file("kit-b.txt", "src/kit/b.txt")],
        },
      ],
    }),
  );
}

let project: string;
let regDir: string;
const registry = () => createRegistry(regDir).load();
const add = async (name: string) =>
  addItem({
    registry: await registry(),
    projectDir: project,
    name,
    manifest: await readManifest(project),
  });
const update = async (name: string) =>
  updateItem({
    registry: await registry(),
    projectDir: project,
    name,
    manifest: await readManifest(project),
  });
const read = (target: string) => readFile(join(project, target), "utf8");

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "moderno-proj-"));
  regDir = await mkdtemp(join(tmpdir(), "moderno-reg-"));
  await publish(regDir, "1.0.0");
});
afterEach(async () => {
  await rm(project, { recursive: true, force: true });
  await rm(regDir, { recursive: true, force: true });
});

describe("add keeps an edited dependency", () => {
  it("does not reset an installed dependency the consumer edited", async () => {
    await add("button");
    await writeFile(join(project, "src/ui/button.tsx"), "my button\n");

    const result = await add("hero");

    expect(await read("src/ui/button.tsx")).toBe("my button\n");
    expect(result.kept).toEqual(["src/ui/button.tsx"]);
    expect(await read("src/blocks/hero.tsx")).toBe("hero.tsx v1.0.0\n");
    // `update` still sees the edit as an edit, not as the consumer's own file.
    expect((await update("button")).files[0]!.status).toBe("skipped-edited");
  });

  it("still reinstalls an unedited dependency", async () => {
    await add("button");
    await publish(regDir, "2.0.0");

    await add("hero");

    expect(await read("src/ui/button.tsx")).toBe("button.tsx v2.0.0\n");
    expect((await readManifest(project)).items.button!.version).toBe("2.0.0");
  });

  it("still reinstalls the item named on the command line, edited or not", async () => {
    await add("button");
    await writeFile(join(project, "src/ui/button.tsx"), "my button\n");

    await add("button");

    expect(await read("src/ui/button.tsx")).toBe("button.tsx v1.0.0\n");
  });
});

describe("update that keeps an edited file", () => {
  it("records the files it rewrote, so the next update does not report them as edited", async () => {
    await add("kit");
    await publish(regDir, "2.0.0");
    await writeFile(join(project, "src/kit/a.txt"), "my a\n");

    const first = await update("kit");
    expect(first.files).toEqual([
      { target: "src/kit/a.txt", status: "skipped-edited" },
      { target: "src/kit/b.txt", status: "updated" },
    ]);

    const second = await update("kit");
    expect(second.files).toEqual([
      { target: "src/kit/a.txt", status: "skipped-edited" },
      { target: "src/kit/b.txt", status: "up-to-date" },
    ]);
    expect(await read("src/kit/a.txt")).toBe("my a\n");
    // Not every file reached 2.0.0, so the item keeps the version it had.
    expect((await readManifest(project)).items.kit!.version).toBe("1.0.0");
  });
});
