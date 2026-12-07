import { describe, expect, it } from "vitest";
import { checkAnatomy } from "./anatomy.ts";

function page(group: string, body: string): string {
  return `---\ntitle: Demo\ndescription: Demo\ngroup: ${group}\norder: 1\n---\n\n${body}`;
}

describe("checkAnatomy — required section order on item docs pages", () => {
  it("passes when an English component page has Preview + all four sections in order", () => {
    const res = checkAnatomy([
      {
        id: "en/button",
        content: page(
          "Components",
          `<Preview />\n\n## Installation\n\n## Usage\n\n## API Reference\n\n## Examples\n`,
        ),
      },
    ]);
    expect(res).toEqual({ ok: true, checked: 1, issues: [] });
  });

  it("passes for Spanish item pages with localized headings", () => {
    const res = checkAnatomy([
      {
        id: "es/button",
        content: page(
          "Componentes",
          `<Preview />\n\n## Instalación\n\n## Uso\n\n## Referencia de API\n\n## Ejemplos\n`,
        ),
      },
      {
        id: "es/auth",
        content: page(
          "Flujos",
          `<Preview />\n\n## Instalación\n\n## Uso\n\n## Referencia de la API\n\n## Ejemplos\n`,
        ),
      },
    ]);
    expect(res).toEqual({ ok: true, checked: 2, issues: [] });
  });

  it("reports a missing section such as ## Examples", () => {
    const res = checkAnatomy([
      {
        id: "en/auth",
        content: page(
          "Flows",
          `<Preview />\n\n## Installation\n\n## Usage\n\n## API Reference\n\n## Notes\n`,
        ),
      },
    ]);
    expect(res.ok).toBe(false);
    expect(res.issues).toEqual([
      { id: "en/auth", reason: 'missing required section "## Examples"' },
    ]);
  });

  it("reports out-of-order sections and a Preview placed below Installation", () => {
    const res = checkAnatomy([
      {
        id: "en/widget",
        content: page(
          "Blocks",
          `## Installation\n\n<Preview />\n\n## Examples\n\n## Usage\n\n## API Reference\n`,
        ),
      },
    ]);
    expect(res.ok).toBe(false);
    expect(res.issues.map((i) => i.reason)).toEqual([
      "<Preview> must appear before the first section (## Installation)",
      '"## Examples" must appear after "## API Reference"',
    ]);
  });

  it("ignores non-item groups (Start, Guides) and group overview pages", () => {
    const res = checkAnatomy([
      { id: "en/index", content: page("Start", `## Welcome\n`) },
      { id: "en/genui", content: page("Guides", `## Overview\n`) },
      { id: "en/flows", content: page("Flows", `## All flows\n`) },
    ]);
    expect(res).toEqual({ ok: true, checked: 0, issues: [] });
  });
});
