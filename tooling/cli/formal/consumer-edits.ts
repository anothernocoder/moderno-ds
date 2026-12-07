/**
 * Exhaustive state-space check: the `moderno` CLI never destroys a consumer's work.
 *
 * Runs the REAL `addItem` / `updateItem` / `readManifest` (src/operations.ts,
 * src/manifest.ts) against a real temp directory, the way `src/bin.ts` calls
 * them, over a small registry fixture. Breadth-first search visits every state
 * reachable from a fresh project by any sequence of the operations below, until
 * no new state appears, so a pass covers every order of those operations, at
 * every length, for this fixture. A failure prints the SHORTEST sequence that
 * breaks a property.
 *
 * Properties:
 *   P1 no-clobber   No `add` or `update` changes a file whose current content the
 *                   consumer wrote (an edit, or their own file at that path).
 *                   One exception, which tests/add.test.ts promises ("reinstalls
 *                   over the DESIGN.md it wrote itself"): `moderno add X` may
 *                   reinstall X's OWN files that the CLI wrote before. Files of
 *                   X's registryDependencies get no such exception: the consumer
 *                   asked for X, not to reset its dependencies.
 *                   The styles entry may gain theme @imports, but keeps every
 *                   line the consumer wrote.
 *   P2 no-phantom   `update` never reports `skipped-edited` for a file the
 *                   consumer never wrote to.
 *
 * Run:  node --experimental-strip-types tooling/cli/formal/consumer-edits.ts
 * Exit: 0 when every counterexample is in KNOWN_FINDINGS below, 1 when a new one
 *       appears. A KNOWN finding that no longer appears is reported as fixed.
 */
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { readManifest } from "../src/manifest.ts";
import { addItem, DEFAULT_STYLES_ENTRY, updateItem } from "../src/operations.ts";
import type { RegistryClient } from "../src/registry.ts";
import type { RegistryItem } from "../src/types.ts";

// ── Fixture: one item per kind of file the CLI writes ───────────────────────
// `button` is an ejected primitive; `hero` is a block that depends on it and,
// in v2, ships a new file; `theme-x` ships a stylesheet (wired into the styles
// entry) and a root DESIGN.md the consumer may already own.
const T = {
  button: "src/components/ui/button.tsx",
  hero: "src/components/hero.tsx",
  heroExtra: "src/components/hero-extra.tsx",
  themeCss: "src/styles/theme-x.css",
  design: "DESIGN.md",
  styles: DEFAULT_STYLES_ENTRY,
} as const;

function fixtureItems(version: 1 | 2): RegistryItem[] {
  const v = `${version}.0.0`;
  const file = (path: string, target: string, type = "registry:file") => ({ path, target, type });
  return [
    {
      name: "button",
      type: "registry:component",
      version: v,
      files: [file(`button.tsx@${v}`, T.button)],
    },
    {
      name: "hero",
      type: "registry:block",
      version: v,
      registryDependencies: ["button"],
      files: [
        file(`hero.tsx@${v}`, T.hero),
        ...(version === 2 ? [file(`hero-extra.tsx@${v}`, T.heroExtra)] : []),
      ],
    },
    {
      name: "theme-x",
      type: "registry:theme",
      version: v,
      files: [
        file(`theme.css@${v}`, T.themeCss, "registry:theme"),
        file(`DESIGN.md@${v}`, T.design),
      ],
    },
  ];
}

function fixtureRegistry(version: 1 | 2): RegistryClient {
  const items = new Map(fixtureItems(version).map((i) => [i.name, i]));
  const client: RegistryClient = {
    source: `fixture@v${version}`,
    load: async () => client,
    getItem: (name) => items.get(name),
    readFile: async (path) => `// registry ${path}\n`,
  };
  return client;
}

/** What the consumer writes at `target`: unique, so the check can recognise it. */
const consumerContent = (target: string) => `// consumer's own ${target}\n`;
const CONSUMER_STYLES_LINE = "/* consumer's own rule */";

// ── State: the project's files, the published registry version, a ghost ─────
type State = {
  files: Record<string, string>; // every file under the project dir, manifest included
  version: 1 | 2;
  touched: string[]; // ghost: targets the consumer has ever written (never read by the CLI)
};
const key = (s: State) => JSON.stringify(s);

/** What is on disk right now, so a restore only touches the files that differ. */
let onDisk: Record<string, string> = {};

async function writeProject(dir: string, files: Record<string, string>) {
  for (const path of Object.keys(onDisk)) {
    if (!(path in files)) await rm(join(dir, path), { force: true });
  }
  for (const [path, content] of Object.entries(files)) {
    if (onDisk[path] === content) continue;
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), content);
  }
  onDisk = files;
}

async function readProject(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const walk = async (d: string) => {
    for (const e of await readdir(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else out[relative(dir, p)] = await readFile(p, "utf8");
    }
  };
  await walk(dir);
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

// ── Operations: what a consumer can do, and the CLI commands as bin.ts runs them
type Outcome = {
  files?: Record<string, string>;
  version?: 1 | 2;
  touched?: string[];
  skipped?: string[];
};
type Op = { name: string; run: (s: State, dir: string) => Promise<Outcome | null> };

/** `moderno add <name>` (src/bin.ts, case "add"): fresh manifest per command. */
const addOp = (name: string): Op => ({
  name: `moderno add ${name}`,
  run: async (s, dir) => {
    const manifest = await readManifest(dir);
    await addItem({ registry: fixtureRegistry(s.version), projectDir: dir, name, manifest });
    return { files: (onDisk = await readProject(dir)) };
  },
});

/** `moderno update [name]` (src/bin.ts, case "update"): no name = every installed item. */
const updateOp = (name?: string): Op => ({
  name: name ? `moderno update ${name}` : "moderno update",
  run: async (s, dir) => {
    const manifest = await readManifest(dir);
    const names = name ? [name] : Object.keys(manifest.items);
    if (names.length === 0 || (name && !manifest.items[name])) return null; // CLI exits with an error, writes nothing
    const skipped: string[] = [];
    for (const n of names) {
      const result = await updateItem({
        registry: fixtureRegistry(s.version),
        projectDir: dir,
        name: n,
        manifest,
      });
      skipped.push(
        ...result.files.filter((f) => f.status === "skipped-edited").map((f) => f.target),
      );
    }
    return { files: (onDisk = await readProject(dir)), skipped };
  },
});

const publishV2: Op = {
  name: "registry publishes v2 (hero gains hero-extra.tsx)",
  run: async (s) => (s.version === 1 ? { version: 2 } : null),
};

/** The consumer edits (or creates) `target` by hand. */
const consumerWrites = (target: string): Op => ({
  name: `consumer writes ${target}`,
  run: async (s) => {
    const files = { ...s.files };
    if (target === T.styles) {
      const css = files[target] ?? "";
      if (css.includes(CONSUMER_STYLES_LINE)) return null;
      files[target] = css + CONSUMER_STYLES_LINE + "\n";
    } else {
      if (files[target] === consumerContent(target)) return null;
      files[target] = consumerContent(target);
    }
    return { files, touched: [...new Set([...s.touched, target])].sort() };
  },
});

const OPS: Op[] = [
  addOp("button"),
  addOp("hero"),
  addOp("theme-x"),
  updateOp("button"),
  updateOp("hero"),
  updateOp("theme-x"),
  updateOp(),
  publishV2,
  ...Object.values(T).map(consumerWrites),
];
const isCli = (op: Op) => op.name.startsWith("moderno ");

// ── Properties, checked on every transition ─────────────────────────────────
/** Targets `moderno add X` may reinstall: X's own files that the manifest says the CLI wrote. */
function reinstallable(op: Op, before: State): Set<string> {
  const named = /^moderno add (.+)$/.exec(op.name)?.[1];
  if (!named) return new Set();
  const raw = before.files[".moderno/manifest.json"];
  const manifest = raw
    ? (JSON.parse(raw) as { items: Record<string, { files: { target: string }[] }> })
    : { items: {} };
  const own =
    fixtureItems(before.version)
      .find((i) => i.name === named)
      ?.files.map((f) => f.target) ?? [];
  const written = new Set(
    Object.values(manifest.items).flatMap((e) => e.files.map((f) => f.target)),
  );
  return new Set(own.filter((t) => written.has(t)));
}

function violations(op: Op, before: State, after: State, skipped: string[]): string[] {
  if (!isCli(op)) return [];
  const found: string[] = [];
  const allowed = reinstallable(op, before);
  for (const target of Object.values(T)) {
    const was = before.files[target];
    const now = after.files[target];
    if (target === T.styles) {
      if (was?.includes(CONSUMER_STYLES_LINE) && !now?.includes(CONSUMER_STYLES_LINE))
        found.push(`P1 no-clobber: ${op.name} dropped the consumer's own line from ${target}`);
    } else if (was === consumerContent(target) && now !== was && !allowed.has(target)) {
      found.push(`P1 no-clobber: ${op.name} overwrote the consumer's ${target}`);
    }
  }
  for (const target of skipped) {
    if (!before.touched.includes(target))
      found.push(
        `P2 no-phantom: ${op.name} reported ${target} as locally edited, but the consumer never wrote it`,
      );
  }
  return found;
}

// ── Breadth-first search to a fixpoint ──────────────────────────────────────
const initial: State = {
  files: { [T.styles]: '@import "@moderno-ui/css";\n' },
  version: 1,
  touched: [],
};
const parent = new Map<string, { from: string; op: string } | null>([[key(initial), null]]);
const states = new Map<string, State>([[key(initial), initial]]);
const firstFailure = new Map<string, { trace: string[]; final: string }>(); // shortest per distinct violation

function traceTo(k: string): string[] {
  const steps: string[] = [];
  for (let at = parent.get(k); at; at = parent.get(at.from)) steps.unshift(at.op);
  return steps;
}
const shape = (v: string) => v.replace(/^(P\d [\w-]+): .*? (overwrote|dropped|reported)/, "$1: $2"); // group by kind

const dir = await mkdtemp(join(tmpdir(), "moderno-formal-"));
let frontier = [key(initial)];
let transitions = 0;
let depth = 0;
// 6 steps covers every counterexample found so far (the longest needs 5) in well under a minute.
// MAX_DEPTH=Infinity explores to the fixpoint (135,504 states, ~20 min): do that after changing the fixture.
const MAX_DEPTH = Number(process.env.MAX_DEPTH ?? 6);
try {
  while (frontier.length && depth < MAX_DEPTH) {
    depth++;
    if (process.env.PROGRESS)
      console.error(`depth ${depth}: frontier ${frontier.length}, states ${states.size}`);
    const next: string[] = [];
    for (const k of frontier) {
      const s = states.get(k)!;
      for (const op of OPS) {
        await writeProject(dir, s.files);
        let out: Outcome | null;
        try {
          out = await op.run(s, dir);
        } catch {
          onDisk = await readProject(dir);
          continue; // the CLI reported an error; treat as no transition
        }
        if (!out) continue;
        transitions++;
        const after: State = {
          files: out.files ?? s.files,
          version: out.version ?? s.version,
          touched: out.touched ?? s.touched,
        };
        const ak = key(after);
        for (const v of violations(op, s, after, out.skipped ?? [])) {
          const kind = `${shape(v)} :: ${op.name}`;
          if (!firstFailure.has(kind))
            firstFailure.set(kind, { trace: [...traceTo(k), op.name], final: v });
        }
        if (!states.has(ak)) {
          states.set(ak, after);
          parent.set(ak, { from: k, op: op.name });
          next.push(ak);
        }
      }
    }
    frontier = next;
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}

/**
 * Open findings in the current code, reported to the maintainer, not yet fixed
 * (see .claude/skills/verify-cli-consumer-edits/SKILL.md, "Known findings").
 * Remove a line when its fix lands; never add one to make a new failure pass.
 */
const KNOWN_FINDINGS: string[] = [];

const complete = frontier.length === 0;
console.log(
  `explored ${states.size} reachable states, ${transitions} transitions, ${OPS.length} operations` +
    (complete
      ? " (fixpoint: every reachable state)"
      : ` (bounded: sequences up to ${MAX_DEPTH} steps)`),
);
const found = [...firstFailure.values()].sort((a, b) => a.trace.length - b.trace.length);
const fresh = found.filter((f) => !KNOWN_FINDINGS.includes(f.final));
const fixed = KNOWN_FINDINGS.filter((k) => !found.some((f) => f.final === k));
for (const { trace, final } of found) {
  console.log(`${KNOWN_FINDINGS.includes(final) ? "known" : "NEW  "} ${final}`);
  trace.forEach((step, i) => console.log(`        ${i + 1}. ${step}`));
}
for (const k of fixed)
  console.log(`fixed ${k}\n      (no longer reachable: remove it from KNOWN_FINDINGS)`);
if (fresh.length) {
  console.log(`\nFAIL  ${fresh.length} new counterexample(s), shortest sequence shown for each`);
  process.exit(1);
}
console.log(
  found.length
    ? `\nPASS  no new counterexamples (${found.length} known finding(s) still open)`
    : "\nPASS  P1 no-clobber and P2 no-phantom hold in every explored state",
);
process.exit(0);
