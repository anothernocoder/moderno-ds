import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { writeAgentsStanza } from "./agents-md.ts";
import { COMPONENTS_CONFIG, type ComponentsConfig } from "./config.ts";
import { unifiedDiff } from "./diff.ts";
import { hashContent } from "./hash.ts";
import { writeManifest } from "./manifest.ts";
import { DEFAULT_REGISTRY_URL, type RegistryClient } from "./registry.ts";
import type { Manifest, ManifestEntry, ManifestFile, RegistryItem } from "./types.ts";

/** Default consumer stylesheet that `init` scaffolds and themes append to. */
export const DEFAULT_STYLES_ENTRY = "src/styles/moderno.css";

/**
 * Scaffold the consumer project: a components.json (registry + paths) and a
 * single-import styles entry. The user imports only `moderno.css` in their app;
 * `add <theme>` later appends a relative `@import` for the theme.
 */
export async function initProject(opts: {
  projectDir: string;
  registry?: string;
  stylesEntry?: string;
  claude?: boolean;
}): Promise<{ agentsFiles: string[] }> {
  const stylesEntry = opts.stylesEntry ?? DEFAULT_STYLES_ENTRY;
  const configFile = join(opts.projectDir, COMPONENTS_CONFIG);
  if (!(await fileExists(configFile))) {
    const config: ComponentsConfig = {
      $schema: "https://moderno.style/schema/components.json",
      registry: opts.registry ?? DEFAULT_REGISTRY_URL,
      stylesEntry,
      aliases: { components: "src/components", ui: "src/components/ui", styles: "src/styles" },
    };
    await writeFileEnsuringDir(configFile, JSON.stringify(config, null, 2) + "\n");
  }

  const entryFile = join(opts.projectDir, stylesEntry);
  if (!(await fileExists(entryFile))) {
    await writeFileEnsuringDir(entryFile, '@import "@moderno-ui/css";\n');
  }

  const { files: agentsFiles } = await writeAgentsStanza({
    projectDir: opts.projectDir,
    claude: opts.claude,
  });
  return { agentsFiles };
}

async function fileExists(file: string): Promise<boolean> {
  try {
    await readFile(file, "utf8");
    return true;
  } catch {
    return false;
  }
}

type AddOptions = {
  registry: RegistryClient;
  projectDir: string;
  name: string;
  manifest: Manifest;
  stylesEntry?: string;
};

/** Resolve an item's registryDependencies depth-first, deepest first, deduped. */
function resolveInstallOrder(registry: RegistryClient, name: string): RegistryItem[] {
  const order: RegistryItem[] = [];
  const seen = new Set<string>();
  const visit = (n: string) => {
    if (seen.has(n)) return;
    seen.add(n);
    const item = registry.getItem(n);
    if (!item) throw new Error(`registry item not found: "${n}"`);
    for (const dep of item.registryDependencies ?? []) visit(dep);
    order.push(item);
  };
  visit(name);
  return order;
}

async function writeFileEnsuringDir(file: string, content: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}

/** Append a relative `@import` for a theme to the styles entry, idempotently. */
async function appendThemeImport(
  projectDir: string,
  stylesEntry: string,
  themeTarget: string,
): Promise<void> {
  const entryFile = join(projectDir, stylesEntry);
  let css: string;
  try {
    css = await readFile(entryFile, "utf8");
  } catch {
    css = '@import "@moderno-ui/css";\n';
  }
  const specifier = `./${basename(themeTarget)}`;
  const line = `@import "${specifier}";`;
  if (css.includes(line)) return;
  await writeFileEnsuringDir(entryFile, css.replace(/\s*$/, "\n") + line + "\n");
}

export type AddResult = {
  /** Every item written, dependencies first, the requested item last. */
  installed: string[];
  /** npm packages the installed items need, deduped across the whole tree. */
  dependencies: string[];
  /**
   * Targets left alone: a file the CLI never wrote was already there (a
   * project's own DESIGN.md, say), or a dependency's file the consumer edited.
   * `diff` shows the registry version.
   */
  kept: string[];
};

/** Whether any installed item records `target`: a file the CLI wrote, not the consumer. */
function writtenByCli(manifest: Manifest, target: string): boolean {
  return Object.values(manifest.items).some((entry) =>
    entry.files.some((f) => f.target === target),
  );
}

/**
 * Install a registry item (and its registryDependencies) into the project:
 * copy each file to its target, record version + a pristine content hash in the
 * manifest, and wire theme stylesheets into the styles entry.
 *
 * The walk is what makes the tiers useful: `add auth` (a flow) installs the
 * screens it composes and the blocks those screens compose, each recorded under
 * its own version, so `update` and `diff` stay per item afterwards.
 *
 * `add` reinstalls over its own files, but never over one it did not write: a
 * theme ships a DESIGN.md to the project root, where the consumer may already
 * keep their own. It also leaves alone a dependency the consumer has edited:
 * they asked for the item, not to reset what it builds on. `update` is the way
 * to bring that dependency forward.
 */
export async function addItem(opts: AddOptions): Promise<AddResult> {
  const { registry, projectDir, name, manifest } = opts;
  const stylesEntry = opts.stylesEntry ?? DEFAULT_STYLES_ENTRY;
  const items = resolveInstallOrder(registry, name);
  const installed: string[] = [];
  const dependencies = new Set<string>();
  const kept: string[] = [];

  for (const item of items) {
    for (const dep of item.dependencies ?? []) dependencies.add(dep);
    if (item.name !== name) {
      const edited = await editedTargets(projectDir, manifest.items[item.name]);
      if (edited.length > 0) {
        kept.push(...edited);
        continue;
      }
    }
    const files: ManifestFile[] = [];
    for (const file of item.files) {
      const content = await registry.readFile(file.path);
      const dest = join(projectDir, file.target);
      const onDisk = await readFileOrNull(dest);
      if (onDisk !== null && onDisk !== content && !writtenByCli(manifest, file.target)) {
        kept.push(file.target);
        continue;
      }
      await writeFileEnsuringDir(dest, content);
      files.push({ target: file.target, hash: hashContent(content) });
      // Only the stylesheet is imported: a theme's DESIGN.md ships as a registry:file.
      if (item.type === "registry:theme" && file.type === "registry:theme") {
        await appendThemeImport(projectDir, stylesEntry, file.target);
      }
    }
    manifest.items[item.name] = { version: item.version, type: item.type, files };
    installed.push(item.name);
  }
  await writeManifest(projectDir, manifest);
  return { installed, dependencies: [...dependencies], kept };
}

type ItemOptions = {
  registry: RegistryClient;
  projectDir: string;
  name: string;
  manifest: Manifest;
};

async function readFileOrNull(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch {
    return null;
  }
}

/** An installed item's files whose content no longer matches what the CLI wrote. */
async function editedTargets(
  projectDir: string,
  entry: ManifestEntry | undefined,
): Promise<string[]> {
  const edited: string[] = [];
  for (const file of entry?.files ?? []) {
    const onDisk = await readFileOrNull(join(projectDir, file.target));
    if (onDisk !== null && hashContent(onDisk) !== file.hash) edited.push(file.target);
  }
  return edited;
}

function pristineHashFor(entry: ManifestEntry | undefined, target: string): string | undefined {
  return entry?.files.find((f) => f.target === target)?.hash;
}

export type FileUpdateStatus = "updated" | "up-to-date" | "skipped-edited";
export type UpdateResult = {
  name: string;
  version: string;
  status: FileUpdateStatus;
  files: Array<{ target: string; status: FileUpdateStatus }>;
};

/**
 * Re-install an item from the registry, but only over files the consumer has
 * NOT edited (on-disk hash still equals the manifest's pristine hash). Edited
 * files are left untouched and reported as conflicts — this is what makes
 * `update` safe to run and is why primitives must be themed, not edited.
 */
export async function updateItem(opts: ItemOptions): Promise<UpdateResult> {
  const { registry, projectDir, name, manifest } = opts;
  const item = registry.getItem(name);
  if (!item) throw new Error(`registry item not found: "${name}"`);
  const entry = manifest.items[name];
  if (!entry) throw new Error(`"${name}" is not installed (no manifest entry)`);

  const files: Array<{ target: string; status: FileUpdateStatus }> = [];
  const newManifestFiles: ManifestFile[] = [];
  let anyEdited = false;

  for (const file of item.files) {
    const dest = join(projectDir, file.target);
    const registryContent = await registry.readFile(file.path);
    const onDisk = await readFileOrNull(dest);
    const pristine = pristineHashFor(entry, file.target);

    if (onDisk !== null && pristine !== undefined && hashContent(onDisk) !== pristine) {
      anyEdited = true;
      files.push({ target: file.target, status: "skipped-edited" });
      newManifestFiles.push({ target: file.target, hash: pristine });
      continue;
    }
    // A file the CLI never wrote (one `add` kept, or one a new version of the
    // item introduces over an existing file) is the consumer's own: preserved
    // like an edit.
    if (onDisk !== null && onDisk !== registryContent && !writtenByCli(manifest, file.target)) {
      anyEdited = true;
      files.push({ target: file.target, status: "skipped-edited" });
      continue;
    }
    if (onDisk === registryContent) {
      files.push({ target: file.target, status: "up-to-date" });
      newManifestFiles.push({ target: file.target, hash: hashContent(registryContent) });
      continue;
    }
    await writeFileEnsuringDir(dest, registryContent);
    files.push({ target: file.target, status: "updated" });
    newManifestFiles.push({ target: file.target, hash: hashContent(registryContent) });
  }

  const status: FileUpdateStatus = anyEdited
    ? "skipped-edited"
    : files.some((f) => f.status === "updated")
      ? "updated"
      : "up-to-date";

  // Record every file written, even when an edit was kept: otherwise the next
  // update compares those files against stale hashes and reports them as
  // edited. The item reaches the new version only once every file has.
  const version = anyEdited ? entry.version : item.version;
  manifest.items[name] = { version, type: item.type, files: newManifestFiles };
  await writeManifest(projectDir, manifest);

  return { name, version: manifest.items[name]!.version, status, files };
}

export type DiffResult = {
  name: string;
  changed: boolean;
  files: Array<{ target: string; diff: string; changed: boolean }>;
};

/** Show what differs between the installed files and the current registry version. */
export async function diffItem(opts: ItemOptions): Promise<DiffResult> {
  const { registry, projectDir, name } = opts;
  const item = registry.getItem(name);
  if (!item) throw new Error(`registry item not found: "${name}"`);

  const files: DiffResult["files"] = [];
  for (const file of item.files) {
    const onDisk = (await readFileOrNull(join(projectDir, file.target))) ?? "";
    const registryContent = await registry.readFile(file.path);
    const diff = unifiedDiff(
      onDisk,
      registryContent,
      `installed ${file.target}`,
      `registry ${file.path}`,
    );
    files.push({ target: file.target, diff, changed: diff !== "" });
  }
  return { name, changed: files.some((f) => f.changed), files };
}
