import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import postcss, { type AtRule, type Declaration, type Rule } from "postcss";
import componentsCssAggregator from "../../../tooling/gen/src/aggregators/components-css.ts";
import { withGeneratedBanner } from "../../../tooling/gen/src/banner.ts";
import {
  normalizeSelector,
  partialNames,
  prop,
  readComponentsCss,
  readPartial,
  ruleDecls,
} from "./stylesheet.ts";

/*
 * Guards over the whole published stylesheet. A scope's own contract lives in
 * `components-css.<scope>.test.ts`, next to its partial.
 */
const css = readComponentsCss();
const root = postcss.parse(css);

const decls: Declaration[] = [];
root.walkDecls((d: Declaration) => {
  decls.push(d);
});
const selectors: string[] = [];
root.walkRules((r: Rule) => {
  selectors.push(r.selector);
});

/** Props whose value paints a brand colour — must come from a token, never a literal. */
const COLOR_PROPS = new Set([
  "color",
  "background",
  "background-color",
  "border-color",
  "outline-color",
  "fill",
  "stroke",
]);

describe("@moderno-ui/core components.css — Ark scope/part convention (F1.2)", () => {
  it("targets [data-scope]/[data-part], never component-owned class names", () => {
    expect(selectors.length).toBeGreaterThan(0);
    expect(selectors.some((s) => s.includes("[data-scope") || s.includes("[data-part"))).toBe(true);
    // No bare class-name selectors like `.button` / `.btn`.
    expect(selectors.some((s) => /(^|\s|,)\.[a-z]/i.test(s))).toBe(false);
  });

  it("declares the cascade layers (skeleton: base + components)", () => {
    expect(css).toMatch(/@layer\s+moderno\.base\s*,\s*moderno\.components/);
  });
});

/*
 * `pnpm gen` (the components-css aggregator) wraps every scope partial in
 * `@layer moderno.components` and closes the layer with `_hidden.css`. A
 * partial that opened a layer of its own would leave the components layer,
 * and a part rule after the `[hidden]` one could re-show a hidden part.
 */
describe("@moderno-ui/core components.css — one partial per scope, assembled", () => {
  it.each(partialNames().filter((name) => name !== "_base"))(
    "%s.css holds bare rules: no @layer of its own",
    (name) => {
      expect(readPartial(name)).not.toMatch(/@layer\b/);
    },
  );

  it("closes the components layer with the [hidden] rule", () => {
    const layer = root.last as AtRule;
    expect(`@${layer.name} ${layer.params}`).toBe("@layer moderno.components");
    expect((layer.last as Rule).selector).toBe("[data-scope][data-part][hidden]");
  });

  it("matches the output of pnpm gen (components-css) — never hand-edited or stale", () => {
    const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
    const expected = withGeneratedBanner(
      "components-css",
      componentsCssAggregator.source,
      componentsCssAggregator.output,
      componentsCssAggregator.generate({ root: repoRoot, outputs: [] }),
    );
    expect(
      css,
      "packages/core/src/styles/components.css drifted from packages/core/src/styles/components/*.css — edit the partial and run `pnpm gen`",
    ).toBe(expected);
  });
});

describe("@moderno-ui/core components.css — zero baked brand values (F1.2)", () => {
  it("contains no literal colour values (hex / rgb / hsl / oklch)", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/\b(rgb|rgba|hsl|hsla|oklch|oklab)\(/i);
  });

  /*
   * Non-brand keyword values: not literal colours, so not a contract breach.
   * `currentColor` is the chart pattern — a series <g> sets `color` from a
   * --chart-* slot and its shapes paint with currentColor, so the colour still
   * traces back to a token. `none`/`transparent`/`inherit` carry no brand value.
   */
  const COLOR_KEYWORDS = new Set(["none", "currentcolor", "transparent", "inherit"]);

  it("paints every colour-bearing property from a contract variable or a non-brand keyword", () => {
    for (const d of decls) {
      if (!COLOR_PROPS.has(d.prop)) continue;
      if (COLOR_KEYWORDS.has(d.value.trim().toLowerCase())) continue;
      expect(d.value, `${d.prop}: ${d.value} is not a var(--…) reference`).toMatch(/var\(--/);
    }
  });

  it("derives any border-radius from the --radius contract slot", () => {
    for (const d of decls) {
      if (d.prop !== "border-radius") continue;
      expect(d.value, `border-radius: ${d.value}`).toMatch(/var\(--radius/);
    }
  });

  it("sets font-family from --font-sans / --font-mono, not a literal stack", () => {
    for (const d of decls) {
      if (d.prop !== "font-family") continue;
      expect(d.value, `font-family: ${d.value}`).toMatch(/var\(--font-(sans|mono)\)/);
    }
  });

  it("derives spacing (gap, padding, margin) from --spacing-* slots, never literal lengths", () => {
    const SPACING_PROP = /^(gap|row-gap|column-gap|padding(-.*)?|margin(-.*)?)$/;
    const offenders: string[] = [];
    for (const d of decls) {
      if (!SPACING_PROP.test(d.prop)) continue;
      if (/\b(?:0?\.\d+|[1-9]\d*(?:\.\d+)?)(px|rem|em)\b/i.test(d.value)) {
        offenders.push(`${(d.parent as Rule).selector} { ${d.prop}: ${d.value} }`);
      }
    }
    expect(
      offenders,
      "Use var(--spacing-*) tokens instead of literal px/rem/em lengths for gap/padding/margin",
    ).toEqual([]);
  });

  it("sets gap directly from --spacing-* slots without calc() sub-step workarounds", () => {
    const GAP_PROP = /^(gap|row-gap|column-gap)$/;
    const DIRECT_GAP = /^(?:0|var\(--spacing-\d+\))(?:\s+(?:0|var\(--spacing-\d+\)))?$/;
    const offenders: string[] = [];
    for (const d of decls) {
      if (!GAP_PROP.test(d.prop)) continue;
      if (!DIRECT_GAP.test(d.value.trim())) {
        offenders.push(`${(d.parent as Rule).selector} { ${d.prop}: ${d.value} }`);
      }
    }
    expect(
      offenders,
      "Use direct var(--spacing-*) tokens for gap/row-gap/column-gap instead of calc() divisions",
    ).toEqual([]);
  });

  it("never scales tokens by arbitrary fractional multipliers in calc()", () => {
    // Integers (-1, 2, 3, …) and half-steps >= 1.5 (1.5, 2.5, 3.5) compose on the scale;
    // arbitrary or sub-unit fractions like `* 0.6875`, `* 0.75`, `* 0.65` are disguised magic numbers.
    const ALLOWED_FACTOR = /^-?[1-9]\d*(?:\.5)?$/;
    const FACTOR_PATTERN = /(?:\*\s*(-?\d*\.?\d+)|(-?\d*\.?\d+)\s*\*)/g;
    const offenders: string[] = [];
    for (const d of decls) {
      if (!/\bcalc\(/i.test(d.value) || !/var\(--/.test(d.value)) continue;
      for (const match of d.value.matchAll(FACTOR_PATTERN)) {
        const factor = (match[1] ?? match[2])!;
        if (!ALLOWED_FACTOR.test(factor)) {
          offenders.push(`${(d.parent as Rule).selector} { ${d.prop}: ${d.value} }`);
          break;
        }
      }
    }
    expect(
      offenders,
      "Avoid arbitrary or sub-unit fractional multipliers on var(--*) in calc(); use a real token from the scale",
    ).toEqual([]);
  });

  it("derives non-zero motion durations from --motion-* slots, never literal ms/s", () => {
    const MOTION_PROP = /^(transition(-duration)?|animation(-duration)?)$/;
    const offenders: string[] = [];
    for (const d of decls) {
      if (!MOTION_PROP.test(d.prop)) continue;
      if (/(?:^|[\s,(])(?:0?\.\d+|[1-9]\d*(?:\.\d+)?)m?s\b/i.test(d.value)) {
        offenders.push(`${(d.parent as Rule).selector} { ${d.prop}: ${d.value} }`);
      }
    }
    expect(
      offenders,
      "Use var(--motion-instant | --motion-fast | --motion-normal) instead of literal durations",
    ).toEqual([]);
  });

  it("derives font-size directly from --text-* typography tokens, never literals, calc(), or spacing tokens", () => {
    const offenders: string[] = [];
    for (const d of decls) {
      if (d.prop !== "font-size") continue;
      const val = d.value.trim();
      if (val === "inherit") continue;
      if (!/^var\(--text-[a-z0-9-]+\)$/.test(val)) {
        offenders.push(`${(d.parent as Rule).selector} { font-size: ${d.value} }`);
      }
    }
    expect(
      offenders,
      "Use direct var(--text-*) typography tokens for font-size (never literal lengths, calc(), or --spacing-*)",
    ).toEqual([]);
  });

  it("derives font-weight from --font-weight-* slots, never literal weights", () => {
    const offenders: string[] = [];
    for (const d of decls) {
      if (d.prop !== "font-weight") continue;
      const val = d.value.trim();
      if (val === "inherit") continue;
      if (!/^var\(--font-weight-[a-z]+\)$/.test(val)) {
        offenders.push(`${(d.parent as Rule).selector} { font-weight: ${d.value} }`);
      }
    }
    expect(
      offenders,
      "Use var(--font-weight-*) instead of literal numeric or keyword weights",
    ).toEqual([]);
  });

  it("derives drop shadows from --shadow-* slots (only 1px token hairline rings may be literal)", () => {
    const HAIRLINE_RING = /^(?:inset\s+)?0\s+0\s+0\s+1px\s+.*var\(--/;
    const offenders: string[] = [];
    for (const d of decls) {
      if (d.prop !== "box-shadow") continue;
      const val = d.value.trim();
      if (val === "none") continue;
      for (const layer of postcss.list.comma(val)) {
        const trimmed = layer.trim();
        if (/^var\(--shadow-(sm|md|lg)\)$/.test(trimmed)) continue;
        if (HAIRLINE_RING.test(trimmed)) continue;
        offenders.push(`${(d.parent as Rule).selector} { box-shadow: ${d.value} }`);
      }
    }
    expect(
      offenders,
      "Use var(--shadow-sm | --shadow-md | --shadow-lg) instead of hardcoded drop-shadow values",
    ).toEqual([]);
  });

  it("derives box dimensions from contract tokens (only 0, percentages, keywords, or 1px/2px hairlines may be literal)", () => {
    const DIMENSION_PROP = /^(?:(?:min|max)-)?(?:width|height|inline-size|block-size)$/;
    const LITERAL_LENGTH = /\b(?:0?\.\d+|[1-9]\d*(?:\.\d+)?)(?:px|rem|em)\b/i;
    const HAIRLINE = /^[12]px$/;
    const offenders: string[] = [];
    for (const d of decls) {
      if (!DIMENSION_PROP.test(d.prop)) continue;
      const val = d.value.trim();
      if (HAIRLINE.test(val)) continue;
      if (LITERAL_LENGTH.test(val)) {
        offenders.push(`${(d.parent as Rule).selector} { ${d.prop}: ${d.value} }`);
      }
    }
    expect(
      offenders,
      "Use contract tokens (var(--spacing-*), var(--leading-*), var(--container-*)) instead of literal px/rem/em box dimensions",
    ).toEqual([]);
  });

  it("derives backdrop-filter blur radii from --spacing-* tokens, never literal lengths", () => {
    const BLUR_PROP = /^(?:-webkit-)?backdrop-filter$/;
    const LITERAL_BLUR = /\bblur\(\s*(?:0?\.\d+|[1-9]\d*(?:\.\d+)?)(?:px|rem|em)\s*\)/i;
    const offenders: string[] = [];
    for (const d of decls) {
      if (!BLUR_PROP.test(d.prop)) continue;
      if (LITERAL_BLUR.test(d.value)) {
        offenders.push(`${(d.parent as Rule).selector} { ${d.prop}: ${d.value} }`);
      }
    }
    expect(
      offenders,
      "Use blur(var(--spacing-*)) instead of hardcoded literal blur lengths on backdrop-filter",
    ).toEqual([]);
  });
});

/*
 * A bordered control draws its focus ring INSIDE its box: a 2px ring offset
 * by -2px covers the 1px resting border. An outset ring would leave that
 * border visible inside it, a double border (7ea4320).
 */
describe("@moderno-ui/core components.css — bordered controls ring inset", () => {
  it.each([
    `[data-scope="field"][data-part="input"]:focus-visible`,
    `[data-scope="field"][data-part="textarea"]:focus-visible`,
    `[data-scope="select"][data-part="trigger"]:focus-visible`,
    `[data-scope="pin-input"][data-part="input"]:focus-visible`,
    `[data-scope="number-input"][data-part="control"]:focus-within`,
    `[data-scope="tags-input"][data-part="control"]:focus-within`,
    `[data-scope="combobox"][data-part="control"]:focus-within`,
    `[data-scope="date-picker"][data-part="control"]:focus-within`,
    `[data-scope="toggle"][data-part="root"][data-variant="outline"]:focus-visible`,
    `[data-scope="button"][data-part="root"][data-variant="outline"]:focus-visible`,
  ])("%s", (selector) => {
    const decls = ruleDecls(root, selector);
    expect(prop(decls, "outline")).toBe("2px solid var(--ring)");
    expect(prop(decls, "outline-offset")).toBe("-2px");
  });

  // The borderless Button variants keep the base layer's outset ring.
  it("gives no other Button variant a focus ring of its own", () => {
    const buttonFocusSelectors = selectors
      .flatMap((list) => postcss.list.comma(list))
      .map(normalizeSelector)
      .filter((s) => s.startsWith(`[data-scope="button"]`) && s.includes(":focus"));
    expect(buttonFocusSelectors).toEqual([
      `[data-scope="button"][data-part="root"][data-variant="outline"]:focus-visible`,
    ]);
  });
});

/*
 * `_base.css` owns both `[data-disabled]` / `:disabled` dimming and the
 * nested-part single-dimming reset. Component partials must not copy-paste
 * per-scope `[data-disabled] … :where([data-part]) { opacity: 1 }` resets or
 * redundant `:disabled { opacity: 0.5 }` rules (only `sortable-list` opts out
 * of root/item dimming and re-dims its handle).
 */
describe("@moderno-ui/core components.css — _base.css owns disabled dimming", () => {
  const scopePartials = partialNames().filter((name) => name !== "_base" && name !== "_hidden");

  it("contains no per-partial nested disabled opacity reset workarounds", () => {
    const offenders: string[] = [];
    for (const name of scopePartials) {
      const partialRoot = postcss.parse(readPartial(name));
      partialRoot.walkRules((rule: Rule) => {
        const declProps = new Set<string>();
        rule.walkDecls((d) => {
          declProps.add(d.prop);
        });
        if (!declProps.has("opacity")) return;
        for (const sel of rule.selectors) {
          const normalized = normalizeSelector(sel);
          if (/\[data-disabled\].*(?:\s|>)(\s*:where\()?\[data-part/.test(normalized)) {
            offenders.push(`${name}.css: ${normalized}`);
          }
        }
      });
    }
    expect(
      offenders,
      "Move disabled dimming/reset logic to _base.css instead of per-partial opacity resets",
    ).toEqual([]);
  });

  it("contains no redundant per-partial :disabled dimming rules outside sortable-list", () => {
    const offenders: string[] = [];
    for (const name of scopePartials) {
      if (name === "sortable-list") continue;
      const partialRoot = postcss.parse(readPartial(name));
      partialRoot.walkRules((rule: Rule) => {
        const props = new Map<string, string>();
        rule.walkDecls((d) => {
          props.set(d.prop, d.value.trim());
        });
        if (props.get("opacity") !== "0.5") return;
        for (const sel of rule.selectors) {
          if (/:disabled\b|\[data-disabled\]/.test(sel)) {
            offenders.push(`${name}.css: ${normalizeSelector(sel)}`);
          }
        }
      });
    }
    expect(
      offenders,
      "Delete per-partial :disabled/[data-disabled] { opacity: 0.5 } rules — _base.css handles both",
    ).toEqual([]);
  });
});

/*
 * Every descendant selector targeting a named `[data-part="…"]` must also name
 * its `[data-scope="…"]` on that compound (or use a child combinator `>`).
 * Without `[data-scope]`, `[data-scope="field"][data-size="sm"] [data-part="input"]`
 * leaks into any nested PinInput, Combobox, NumberInput, or Editable inside it.
 */
function splitTopLevelTokens(selector: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let inBracket = false;
  let start = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const c = selector[i]!;
    if (c === "[") inBracket = true;
    else if (c === "]") inBracket = false;
    else if (!inBracket && c === "(") depth += 1;
    else if (!inBracket && c === ")") depth -= 1;
    else if (!inBracket && depth === 0 && /\s/.test(c)) {
      const piece = selector.slice(start, i).trim();
      if (piece) out.push(piece);
      start = i + 1;
    }
  }
  const tail = selector.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

describe("@moderno-ui/core components.css — descendant part selectors are scoped", () => {
  const scopePartials = partialNames().filter((name) => name !== "_base" && name !== "_hidden");

  it('never targets a named [data-part="…"] across a descendant combinator without [data-scope]', () => {
    const offenders: string[] = [];
    for (const name of scopePartials) {
      const partialRoot = postcss.parse(readPartial(name));
      partialRoot.walkRules((rule: Rule) => {
        for (const sel of rule.selectors) {
          const tokens = splitTopLevelTokens(normalizeSelector(sel));
          for (let i = 1; i < tokens.length; i += 1) {
            const token = tokens[i]!;
            const prev = tokens[i - 1]!;
            if (token === ">" || token === "+" || token === "~") continue;
            if (prev === ">" || prev === "+" || prev === "~") continue;
            // Descendant combinator: a compound targeting a named part must include [data-scope=…].
            if (/\[data-part=/.test(token) && !/\[data-scope=/.test(token)) {
              offenders.push(`${name}.css: ${normalizeSelector(sel)}`);
              break;
            }
          }
        }
      });
    }
    expect(
      offenders,
      'Prefix descendant [data-part="…"] compounds with [data-scope="<scope>"] (or use >) so styles cannot leak into nested components',
    ).toEqual([]);
  });
});
