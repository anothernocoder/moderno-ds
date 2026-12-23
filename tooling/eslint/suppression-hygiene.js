/**
 * ESLint plugin enforcing suppression hygiene across JS/TS, Vue, Svelte, and Astro.
 *
 * - `require-suppression-reason`: every `eslint-disable*` directive must carry
 *   an inline `-- <reason>`, and every `svelte-ignore` directive must have an
 *   explanatory comment directly above it (or a parenthetical note) explaining
 *   why the warning cannot be fixed at the source.
 */

const ESLINT_DISABLE_RE = /^eslint-disable(?:-next-line|-line)?(?:\s|$)/;
const ESLINT_ENABLE_RE = /^eslint-enable(?:\s|$)/;
const ESLINT_REASON_RE = /\s--\s+\S/;
const SVELTE_IGNORE_RE = /^svelte-ignore(?:\s|$)/;
const SVELTE_INLINE_NOTE_RE = /\(\s*\S[^)]*\)/;

function isDirective(trimmed) {
  return (
    SVELTE_IGNORE_RE.test(trimmed) ||
    ESLINT_DISABLE_RE.test(trimmed) ||
    ESLINT_ENABLE_RE.test(trimmed)
  );
}

function hasPrecedingReasonComment(comments, index, sourceText) {
  let cursor = index;
  while (cursor > 0) {
    const current = comments[cursor];
    const prev = comments[cursor - 1];
    const between = sourceText.slice(prev.range[1], current.range[0]);
    if (between.trim() !== "") return false;

    const prevText = prev.text.trim();
    if (SVELTE_IGNORE_RE.test(prevText)) {
      cursor -= 1;
      continue;
    }
    return prevText.length > 0 && !isDirective(prevText);
  }
  return false;
}

function collectComments(sourceCode) {
  const byStart = new Map();

  function record(entry, text) {
    if (!entry?.range || typeof text !== "string") return;
    byStart.set(entry.range[0], {
      range: entry.range,
      loc: entry.loc,
      text,
    });
  }

  for (const comment of sourceCode.getAllComments()) {
    record(comment, comment.value);
  }

  const templateComments = sourceCode.ast?.templateBody?.comments;
  if (Array.isArray(templateComments)) {
    for (const comment of templateComments) {
      record(comment, comment.value);
    }
  }

  const tokens = sourceCode.ast?.tokens;
  if (Array.isArray(tokens)) {
    for (const token of tokens) {
      if (token.type === "HTMLComment" && typeof token.value === "string") {
        const inner =
          token.value.startsWith("<!--") && token.value.endsWith("-->")
            ? token.value.slice(4, -3)
            : token.value;
        record(token, inner);
      }
    }
  }

  return [...byStart.values()].sort((a, b) => a.range[0] - b.range[0]);
}

const requireSuppressionReasonRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require an explicit reason on every eslint-disable and svelte-ignore suppression",
    },
    schema: [],
    messages: {
      missingEslintReason:
        "Suppression `eslint-disable` must include `-- <reason>` explaining why the issue cannot be fixed.",
      missingSvelteReason:
        "Suppression `svelte-ignore` must have an explanatory comment directly above it stating why the warning cannot be fixed.",
    },
  },
  create(context) {
    const { sourceCode } = context;

    return {
      "Program:exit"() {
        const comments = collectComments(sourceCode);
        const text = sourceCode.text;

        for (let i = 0; i < comments.length; i++) {
          const comment = comments[i];
          const trimmed = comment.text.trim();

          if (ESLINT_DISABLE_RE.test(trimmed)) {
            if (!ESLINT_REASON_RE.test(trimmed)) {
              context.report({ loc: comment.loc, messageId: "missingEslintReason" });
            }
            continue;
          }

          if (SVELTE_IGNORE_RE.test(trimmed)) {
            if (
              !SVELTE_INLINE_NOTE_RE.test(trimmed) &&
              !hasPrecedingReasonComment(comments, i, text)
            ) {
              context.report({ loc: comment.loc, messageId: "missingSvelteReason" });
            }
          }
        }
      },
    };
  },
};

export const suppressionHygienePlugin = {
  rules: {
    "require-suppression-reason": requireSuppressionReasonRule,
  },
};
