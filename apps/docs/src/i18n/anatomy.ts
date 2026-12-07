import { isLocale, splitId, type Locale } from "./ui.ts";

/** Groups whose non-index pages document an individual primitive, block, screen, or flow. */
const ITEM_GROUPS = new Set([
  "Components",
  "Blocks",
  "Screens",
  "Flows",
  "Componentes",
  "Bloques",
  "Pantallas",
  "Flujos",
]);

/** Group overview slugs that list items rather than documenting a single item. */
const OVERVIEW_SLUGS = new Set(["blocks", "screens", "flows"]);

/** Required H2 headings in order, per locale (each slot may accept synonymous translations). */
export const REQUIRED_SECTIONS: Record<Locale, readonly (readonly string[])[]> = {
  en: [["Installation"], ["Usage"], ["API Reference"], ["Examples"]],
  es: [["Instalación"], ["Uso"], ["Referencia de API", "Referencia de la API"], ["Ejemplos"]],
};

export interface AnatomyPage {
  /** `<locale>/<slug>` id (e.g. `en/button`, `es/auth`). */
  id: string;
  /** Raw MDX file content. */
  content: string;
}

export interface AnatomyIssue {
  id: string;
  reason: string;
}

export interface AnatomyResult {
  ok: boolean;
  checked: number;
  issues: AnatomyIssue[];
}

function parseGroup(content: string): string | undefined {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
  if (!fm) return undefined;
  const line = /^group:\s*(.+)$/m.exec(fm[1]!);
  return line?.[1]?.trim().replace(/^["']|["']$/g, "");
}

function stripFrontmatterAndFences(content: string): string {
  const withoutFm = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
  return withoutFm.replace(/```[\s\S]*?```/g, "");
}

/**
 * Verify every component/block/screen/flow docs page follows the required
 * anatomy: a live `<Preview` before `## Installation`, followed by
 * `## Installation` → `## Usage` → `## API Reference` → `## Examples`
 * (or their Spanish equivalents) in that order.
 */
export function checkAnatomy(pages: AnatomyPage[]): AnatomyResult {
  const issues: AnatomyIssue[] = [];
  let checked = 0;

  for (const { id, content } of pages) {
    const first = id.split("/")[0];
    if (!first || !isLocale(first)) continue;
    const { locale, slug } = splitId(id);
    if (OVERVIEW_SLUGS.has(slug)) continue;

    const group = parseGroup(content);
    if (!group || !ITEM_GROUPS.has(group)) continue;

    checked += 1;
    const body = stripFrontmatterAndFences(content);
    const required = REQUIRED_SECTIONS[locale];

    const h2Matches = [...body.matchAll(/^##\s+(.+?)\s*$/gm)].map((m) => ({
      title: m[1]!,
      index: m.index ?? 0,
    }));

    const previewIndex = body.indexOf("<Preview");
    const firstSectionIndex = h2Matches[0]?.index ?? body.length;
    if (previewIndex === -1) {
      issues.push({ id, reason: "missing <Preview> demo" });
    } else if (previewIndex > firstSectionIndex) {
      issues.push({
        id,
        reason: `<Preview> must appear before the first section (## ${h2Matches[0]!.title})`,
      });
    }

    let lastPos = -1;
    let lastTitle = "";
    for (const aliases of required) {
      const found = h2Matches.find((h) => aliases.includes(h.title));
      const label = aliases[0]!;
      if (!found) {
        issues.push({ id, reason: `missing required section "## ${label}"` });
      } else if (found.index < lastPos) {
        issues.push({
          id,
          reason: `"## ${found.title}" must appear after "## ${lastTitle}"`,
        });
      } else {
        lastPos = found.index;
        lastTitle = found.title;
      }
    }
  }

  return { ok: issues.length === 0, checked, issues };
}
