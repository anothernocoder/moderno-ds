/**
 * ESLint plugin for `apps/docs/tests/e2e/*.spec.ts`.
 *
 * Enforces CLAUDE.md "Test each fact once":
 * - `scheme-loop-color-only`: dark mode changes colours and nothing else
 *   (`packages/css/test/dark-geometry.test.ts`), so `light`/`dark` loops may
 *   only wrap tests asserting colour, contrast, focus-ring, or scheme facts.
 * - `theme-loop-color-only`: themes re-map token values (colours, contrast,
 *   brand styling), so theme loops may only wrap tests asserting colour,
 *   contrast, or style facts.
 * - `width-loop-layout-only`: only layout changes with viewport width, so
 *   width loops may only wrap tests asserting layout or geometry facts.
 */

const SCHEME_STYLE_PROPS = new Set([
  "color",
  "background",
  "backgroundColor",
  "backgroundImage",
  "borderColor",
  "borderTopColor",
  "borderRightColor",
  "borderBottomColor",
  "borderLeftColor",
  "outline",
  "outlineColor",
  "outlineStyle",
  "outlineWidth",
  "fill",
  "stroke",
  "boxShadow",
  "accentColor",
  "caretColor",
  "textDecorationColor",
  "getPropertyValue",
]);

const LAYOUT_GEOMETRY_PROPS = new Set([
  "getBoundingClientRect",
  "getClientRects",
  "boundingBox",
  "viewportSize",
  "offsetWidth",
  "offsetHeight",
  "offsetTop",
  "offsetLeft",
  "clientWidth",
  "clientHeight",
  "scrollWidth",
  "scrollHeight",
  "innerWidth",
  "innerHeight",
]);

const LAYOUT_STYLE_PROPS = new Set([
  "display",
  "flexDirection",
  "flexWrap",
  "gridTemplateColumns",
  "gridTemplateRows",
  "gridColumn",
  "gridRow",
  "gridAutoFlow",
  "width",
  "minWidth",
  "maxWidth",
  "height",
  "minHeight",
  "maxHeight",
  "padding",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "paddingInline",
  "paddingInlineStart",
  "paddingInlineEnd",
  "paddingBlock",
  "paddingBlockStart",
  "paddingBlockEnd",
  "margin",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "gap",
  "columnGap",
  "rowGap",
  "fontSize",
  "lineHeight",
  "textAlign",
  "position",
  "top",
  "right",
  "bottom",
  "left",
  "inset",
  "overflow",
  "overflowX",
  "overflowY",
  "whiteSpace",
  "alignItems",
  "justifyContent",
  "borderRadius",
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "borderBottomLeftRadius",
  "borderBottomRightRadius",
]);

const THEME_IDENT_RE = /^(THEMES|BRANDS)$/i;
const WIDTH_IDENT_RE = /^(WIDTHS|VIEWPORTS|BREAKPOINTS)$/i;
const WIDTH_VAR_RE = /width|viewport|bp|breakpoint/i;
const KNOWN_THEME_NAMES = new Set(["moderno", "contrast"]);

function unwrapTypeExpression(node) {
  let current = node;
  while (
    current &&
    (current.type === "TSAsExpression" ||
      current.type === "TSSatisfiesExpression" ||
      current.type === "TSTypeAssertion" ||
      current.type === "TSNonNullExpression")
  ) {
    current = current.expression;
  }
  return current;
}

function walkAst(root, visitor, skipNode) {
  if (!root || typeof root !== "object") return;
  if (skipNode && skipNode(root)) return;
  visitor(root);
  for (const key of Object.keys(root)) {
    if (key === "parent") continue;
    const value = root[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item.type === "string") {
          walkAst(item, visitor, skipNode);
        }
      }
    } else if (value && typeof value.type === "string") {
      walkAst(value, visitor, skipNode);
    }
  }
}

function isLightDarkArray(node) {
  const expr = unwrapTypeExpression(node);
  if (!expr || expr.type !== "ArrayExpression") return false;
  const strings = new Set();
  for (const el of expr.elements) {
    if (el && el.type === "Literal" && typeof el.value === "string") {
      strings.add(el.value);
    }
  }
  return strings.has("light") && strings.has("dark");
}

function isTestUseColorScheme(node) {
  if (node.type !== "CallExpression") return false;
  const { callee, arguments: args } = node;
  if (
    callee.type !== "MemberExpression" ||
    callee.computed ||
    callee.object.type !== "Identifier" ||
    callee.object.name !== "test" ||
    callee.property.type !== "Identifier" ||
    callee.property.name !== "use"
  ) {
    return false;
  }
  const first = args[0];
  if (!first || first.type !== "ObjectExpression") return false;
  return first.properties.some(
    (prop) =>
      prop.type === "Property" &&
      !prop.computed &&
      ((prop.key.type === "Identifier" && prop.key.name === "colorScheme") ||
        (prop.key.type === "Literal" && prop.key.value === "colorScheme")),
  );
}

function isTestCall(node) {
  if (node.type !== "CallExpression") return false;
  if (node.callee.type === "Identifier" && node.callee.name === "test") return true;
  if (
    node.callee.type === "MemberExpression" &&
    !node.callee.computed &&
    node.callee.object.type === "Identifier" &&
    node.callee.object.name === "test" &&
    node.callee.property.type === "Identifier" &&
    (node.callee.property.name === "only" ||
      node.callee.property.name === "skip" ||
      node.callee.property.name === "fixme" ||
      node.callee.property.name === "slow")
  ) {
    return true;
  }
  return false;
}

function testTitleOf(callNode, sourceCode) {
  const arg = callNode.arguments[0];
  if (!arg) return "<unnamed>";
  if (arg.type === "Literal" && typeof arg.value === "string") return arg.value;
  return sourceCode.getText(arg);
}

function nodeHasSchemeSignal(rootNode, helpersByName, visited) {
  let hasComputedStyle = false;
  let hasStylePropAccess = false;
  let hasDirectSignal = false;
  const referencedIdentifiers = new Set();

  walkAst(rootNode, (node) => {
    if (hasDirectSignal) return;

    if (node.type === "CallExpression") {
      if (node.callee.type === "Identifier" && node.callee.name === "getComputedStyle") {
        hasComputedStyle = true;
      }
      if (
        node.callee.type === "MemberExpression" &&
        !node.callee.computed &&
        node.callee.property.type === "Identifier"
      ) {
        const prop = node.callee.property.name;
        if (prop === "getImageData") {
          hasDirectSignal = true;
          return;
        }
        if (prop === "contains") {
          const arg0 = node.arguments[0];
          const obj = node.callee.object;
          if (
            arg0 &&
            arg0.type === "Literal" &&
            arg0.value === "dark" &&
            obj.type === "MemberExpression" &&
            !obj.computed &&
            obj.property.type === "Identifier" &&
            obj.property.name === "classList"
          ) {
            hasDirectSignal = true;
            return;
          }
        }
        if (prop === "matchMedia") {
          const arg0 = node.arguments[0];
          if (
            arg0 &&
            arg0.type === "Literal" &&
            typeof arg0.value === "string" &&
            arg0.value.includes("prefers-color-scheme")
          ) {
            hasDirectSignal = true;
            return;
          }
        }
      }
    }

    if (node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier") {
      const prop = node.property.name;
      if (prop === "fillStyle") {
        hasDirectSignal = true;
        return;
      }
      if (SCHEME_STYLE_PROPS.has(prop)) {
        hasStylePropAccess = true;
      }
    }

    if (node.type === "Identifier" && helpersByName.has(node.name)) {
      referencedIdentifiers.add(node.name);
    }
  });

  if (hasDirectSignal || (hasComputedStyle && hasStylePropAccess)) return true;

  for (const name of referencedIdentifiers) {
    if (visited.has(name)) continue;
    visited.add(name);
    const helperNode = helpersByName.get(name);
    if (helperNode && nodeHasSchemeSignal(helperNode, helpersByName, visited)) {
      return true;
    }
  }

  return false;
}

function collectHelpers(program) {
  const helpersByName = new Map();
  for (const stmt of program.body) {
    if (stmt.type === "FunctionDeclaration" && stmt.id) {
      helpersByName.set(stmt.id.name, stmt);
    } else if (stmt.type === "VariableDeclaration") {
      for (const decl of stmt.declarations) {
        if (
          decl.id.type === "Identifier" &&
          decl.init &&
          (decl.init.type === "ArrowFunctionExpression" || decl.init.type === "FunctionExpression")
        ) {
          helpersByName.set(decl.id.name, decl.init);
        }
      }
    }
  }
  return helpersByName;
}

function isInsideTestCallback(node) {
  let current = node.parent;
  while (current) {
    if (isTestCall(current)) return true;
    current = current.parent;
  }
  return false;
}

function isThemeArray(node) {
  const expr = unwrapTypeExpression(node);
  if (!expr || expr.type !== "ArrayExpression") return false;
  let hits = 0;
  for (const el of expr.elements) {
    if (
      el &&
      el.type === "Literal" &&
      typeof el.value === "string" &&
      KNOWN_THEME_NAMES.has(el.value)
    ) {
      hits += 1;
    }
  }
  return hits >= 2;
}

function bodySwitchesTheme(bodyNode) {
  let found = false;
  walkAst(bodyNode, (node) => {
    if (found) return;
    if (
      node.type === "MemberExpression" &&
      !node.computed &&
      node.property.type === "Identifier" &&
      node.property.name === "brand" &&
      node.object.type === "MemberExpression" &&
      !node.object.computed &&
      node.object.property.type === "Identifier" &&
      node.object.property.name === "dataset"
    ) {
      found = true;
      return;
    }
    if (
      node.type === "Literal" &&
      (node.value === "moderno-site-theme" || node.value === "data-brand")
    ) {
      found = true;
    }
  });
  return found;
}

function isThemeLoop(loopNode) {
  if (isThemeArray(loopNode.right)) return true;
  if (loopNode.right.type === "Identifier" && THEME_IDENT_RE.test(loopNode.right.name)) return true;
  return bodySwitchesTheme(loopNode.body);
}

function loopVarName(loopNode) {
  if (loopNode.left.type === "VariableDeclaration") {
    const id = loopNode.left.declarations[0]?.id;
    if (id && id.type === "Identifier") return id.name;
  } else if (loopNode.left.type === "Identifier") {
    return loopNode.left.name;
  }
  return "";
}

function isNumericArray(node) {
  const expr = unwrapTypeExpression(node);
  if (!expr || expr.type !== "ArrayExpression" || expr.elements.length < 2) return false;
  return expr.elements.every((el) => el && el.type === "Literal" && typeof el.value === "number");
}

function bodyCallsSetViewportSize(bodyNode) {
  let found = false;
  walkAst(bodyNode, (node) => {
    if (found) return;
    if (
      node.type === "CallExpression" &&
      node.callee.type === "MemberExpression" &&
      !node.callee.computed &&
      node.callee.property.type === "Identifier" &&
      node.callee.property.name === "setViewportSize"
    ) {
      found = true;
    }
  });
  return found;
}

function isWidthLoop(loopNode) {
  if (loopNode.right.type === "Identifier" && WIDTH_IDENT_RE.test(loopNode.right.name)) return true;
  if (isNumericArray(loopNode.right) && WIDTH_VAR_RE.test(loopVarName(loopNode))) return true;
  return bodyCallsSetViewportSize(loopNode.body);
}

function nodeHasLayoutSignal(rootNode, helpersByName, visited) {
  let hasComputedStyle = false;
  let hasLayoutStyleProp = false;
  let hasDirectSignal = false;
  const referencedIdentifiers = new Set();

  walkAst(rootNode, (node) => {
    if (hasDirectSignal) return;

    if (node.type === "CallExpression") {
      if (node.callee.type === "Identifier" && node.callee.name === "getComputedStyle") {
        hasComputedStyle = true;
      }
      if (
        node.callee.type === "MemberExpression" &&
        !node.callee.computed &&
        node.callee.property.type === "Identifier"
      ) {
        const prop = node.callee.property.name;
        if (LAYOUT_GEOMETRY_PROPS.has(prop)) {
          hasDirectSignal = true;
          return;
        }
        if (prop === "matchMedia") {
          const arg0 = node.arguments[0];
          if (
            arg0 &&
            arg0.type === "Literal" &&
            typeof arg0.value === "string" &&
            /width/i.test(arg0.value)
          ) {
            hasDirectSignal = true;
            return;
          }
        }
      }
    }

    if (node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier") {
      const prop = node.property.name;
      if (LAYOUT_GEOMETRY_PROPS.has(prop)) {
        hasDirectSignal = true;
        return;
      }
      if (LAYOUT_STYLE_PROPS.has(prop)) {
        hasLayoutStyleProp = true;
      }
    }

    if (node.type === "Identifier" && helpersByName.has(node.name)) {
      referencedIdentifiers.add(node.name);
    }
  });

  if (hasDirectSignal || (hasComputedStyle && hasLayoutStyleProp)) return true;

  for (const name of referencedIdentifiers) {
    if (visited.has(name)) continue;
    visited.add(name);
    const helperNode = helpersByName.get(name);
    if (helperNode && nodeHasLayoutSignal(helperNode, helpersByName, visited)) {
      return true;
    }
  }

  return false;
}

function createLoopRule({
  description,
  emptyMessageId,
  emptyMessage,
  invalidMessageId,
  invalidMessage,
  matchLoop,
  hasSignal,
}) {
  return {
    meta: {
      type: "problem",
      docs: { description },
      messages: {
        [emptyMessageId]: emptyMessage,
        [invalidMessageId]: invalidMessage,
      },
      schema: [],
    },
    create(context) {
      const sourceCode = context.sourceCode;
      let helpersByName = new Map();

      return {
        Program(program) {
          helpersByName = collectHelpers(program);
        },
        ForOfStatement(loopNode) {
          if (isInsideTestCallback(loopNode)) return;
          if (!matchLoop(loopNode)) return;

          const tests = [];
          walkAst(loopNode.body, (inner) => {
            if (isTestCall(inner)) tests.push(inner);
          });

          if (tests.length === 0) {
            context.report({ node: loopNode, messageId: emptyMessageId });
            return;
          }

          for (const callNode of tests) {
            const fnNode = callNode.arguments[callNode.arguments.length - 1];
            if (!fnNode) continue;
            if (!hasSignal(fnNode, helpersByName, new Set())) {
              context.report({
                node: callNode,
                messageId: invalidMessageId,
                data: { title: testTitleOf(callNode, sourceCode) },
              });
            }
          }
        },
      };
    },
  };
}

export const e2eSchemeLoopPlugin = {
  rules: {
    "scheme-loop-color-only": createLoopRule({
      description:
        "Disallow scheme-independent tests and empty loops inside light/dark colorScheme loops",
      emptyMessageId: "emptySchemeLoop",
      emptyMessage:
        "Remove empty color-scheme loop — no tests run inside it (CLAUDE.md 'Test each fact once').",
      invalidMessageId: "schemeIndependentTest",
      invalidMessage:
        "Move scheme-independent test '{{title}}' into the 'either scheme' describe block outside the colorScheme loop. Dark mode changes colours only (packages/css/test/dark-geometry.test.ts); keep only colour, contrast, focus-ring, or scheme assertions in light/dark loops.",
      matchLoop(loopNode) {
        if (isLightDarkArray(loopNode.right)) return true;
        let usesColorScheme = false;
        walkAst(loopNode.body, (inner) => {
          if (isTestUseColorScheme(inner)) usesColorScheme = true;
        });
        return usesColorScheme;
      },
      hasSignal: nodeHasSchemeSignal,
    }),
    "theme-loop-color-only": createLoopRule({
      description: "Disallow theme-independent tests and empty loops inside theme/brand loops",
      emptyMessageId: "emptyThemeLoop",
      emptyMessage:
        "Remove empty theme loop — no tests run inside it (CLAUDE.md 'Test each fact once').",
      invalidMessageId: "themeIndependentTest",
      invalidMessage:
        "Move theme-independent test '{{title}}' outside the theme loop (CLAUDE.md 'Test each fact once'). Themes change token colours and styling only; keep only colour, contrast, or style assertions inside theme loops.",
      matchLoop: isThemeLoop,
      hasSignal: nodeHasSchemeSignal,
    }),
    "width-loop-layout-only": createLoopRule({
      description: "Disallow non-layout tests and empty loops inside viewport width loops",
      emptyMessageId: "emptyWidthLoop",
      emptyMessage:
        "Remove empty width loop — no tests run inside it (CLAUDE.md 'Test each fact once').",
      invalidMessageId: "widthIndependentTest",
      invalidMessage:
        "Move layout-independent test '{{title}}' outside the width loop (CLAUDE.md 'Test each fact once'). Only layout changes with viewport width; keep only layout or geometry assertions inside width loops.",
      matchLoop: isWidthLoop,
      hasSignal: nodeHasLayoutSignal,
    }),
  },
};
