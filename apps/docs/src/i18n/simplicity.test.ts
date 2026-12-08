import { describe, expect, it } from "vitest";
import {
  checkDocsSimplicity,
  MAX_EXAMPLE_FILE_LINES,
  MAX_FENCED_CODE_LINES,
  MAX_SENTENCE_WORDS,
} from "./simplicity.ts";

describe("apps/docs — simplicity linter", () => {
  it("passes clean, concise prose and compact examples", () => {
    const result = checkDocsSimplicity(
      [
        {
          id: "en/button.mdx",
          content: `---
title: Button
description: Triggers an action.
---

import Preview from "../../../components/Preview.astro";

<Preview examples={{}}>
  <ButtonDemo />
</Preview>

## Usage

\`\`\`tsx
import { Button } from "@moderno-ui/react";
<Button>Save</Button>
\`\`\`

Renders a native button. Pass \`disabled\` when the action cannot run.
`,
        },
      ],
      [
        {
          id: "apps/docs/src/examples/button/react.tsx",
          content: "export default () => <Button />;\n",
        },
      ],
    );
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it("flags prose sentences exceeding maxSentenceWords", () => {
    const longSentence = `${Array.from({ length: MAX_SENTENCE_WORDS + 3 }, (_, i) => `word${i}`).join(" ")}.`;
    const result = checkDocsSimplicity([
      { id: "en/long.mdx", content: `# Title\n\n${longSentence}\n` },
    ]);
    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.rule).toBe("sentence-too-long");
  });

  it("flags banned English and Spanish filler/jargon words in prose, but ignores inline code and fences", () => {
    const result = checkDocsSimplicity([
      {
        id: "en/jargon.mdx",
        content: [
          "Simply pass the prop to leverage the robust API.",
          "Inline `simply` and `leverage` inside code are fine.",
          "```ts",
          "// simply robust inside a code fence is fine",
          "```",
        ].join("\n"),
      },
      {
        id: "es/jargon.mdx",
        content: "Básicamente puedes pasar la prop fácilmente.\n",
      },
    ]);
    expect(result.ok).toBe(false);
    const rules = result.issues.map((i) => `${i.id}:${i.rule}:${i.message}`);
    expect(rules.some((r) => r.includes('"simply"'))).toBe(true);
    expect(rules.some((r) => r.includes('"leverage"'))).toBe(true);
    expect(rules.some((r) => r.includes('"robust"'))).toBe(true);
    expect(rules.some((r) => r.includes('"básicamente"'))).toBe(true);
    expect(rules.some((r) => r.includes('"fácilmente"'))).toBe(true);
    expect(result.issues).toHaveLength(5);
  });

  it("flags oversized fenced code blocks and oversized example files", () => {
    const bigFence = [
      "```tsx",
      ...Array.from({ length: MAX_FENCED_CODE_LINES + 2 }, (_, i) => `const x${i} = ${i};`),
      "```",
    ].join("\n");
    const bigExample = Array.from(
      { length: MAX_EXAMPLE_FILE_LINES + 2 },
      (_, i) => `const y${i} = ${i};`,
    ).join("\n");

    const result = checkDocsSimplicity(
      [{ id: "en/big.mdx", content: bigFence }],
      [{ id: "apps/docs/src/examples/big/react.tsx", content: bigExample }],
    );
    expect(result.ok).toBe(false);
    expect(result.issues.map((i) => i.rule)).toEqual(["code-block-too-long", "example-too-long"]);
  });
});
