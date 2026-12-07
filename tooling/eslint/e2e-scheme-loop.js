/**
 * ESLint plugin for `apps/docs/tests/e2e/*.spec.ts`.
 *
 * Enforces CLAUDE.md "Test each fact once": dark mode changes colours and
 * nothing else (`packages/css/test/dark-geometry.test.ts`), so a Playwright
 * `for (const scheme of ["light", "dark"])` loop may only wrap tests that
 * actually assert a colour, contrast, focus-ring, or colour-scheme fact.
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

export const e2eSchemeLoopPlugin = {
  rules: {
    "scheme-loop-color-only": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Disallow scheme-independent tests and empty loops inside light/dark colorScheme loops",
        },
        messages: {
          emptySchemeLoop:
            "Remove empty color-scheme loop — no tests run inside it (CLAUDE.md 'Test each fact once').",
          schemeIndependentTest:
            "Move scheme-independent test '{{title}}' into the 'either scheme' describe block outside the colorScheme loop. Dark mode changes colours only (packages/css/test/dark-geometry.test.ts); keep only colour, contrast, focus-ring, or scheme assertions in light/dark loops.",
        },
        schema: [],
      },
      create(context) {
        const sourceCode = context.sourceCode;
        const helpersByName = new Map();

        return {
          Program(program) {
            for (const stmt of program.body) {
              if (stmt.type === "FunctionDeclaration" && stmt.id) {
                helpersByName.set(stmt.id.name, stmt);
              } else if (stmt.type === "VariableDeclaration") {
                for (const decl of stmt.declarations) {
                  if (
                    decl.id.type === "Identifier" &&
                    decl.init &&
                    (decl.init.type === "ArrowFunctionExpression" ||
                      decl.init.type === "FunctionExpression")
                  ) {
                    helpersByName.set(decl.id.name, decl.init);
                  }
                }
              }
            }
          },
          ForOfStatement(loopNode) {
            let usesColorScheme = isLightDarkArray(loopNode.right);
            if (!usesColorScheme) {
              walkAst(loopNode.body, (inner) => {
                if (isTestUseColorScheme(inner)) usesColorScheme = true;
              });
            }
            if (!usesColorScheme) return;

            const tests = [];
            walkAst(loopNode.body, (inner) => {
              if (isTestCall(inner)) tests.push(inner);
            });

            if (tests.length === 0) {
              context.report({
                node: loopNode,
                messageId: "emptySchemeLoop",
              });
              return;
            }

            for (const callNode of tests) {
              const fnNode = callNode.arguments[callNode.arguments.length - 1];
              if (!fnNode) continue;
              const visited = new Set();
              if (!nodeHasSchemeSignal(fnNode, helpersByName, visited)) {
                context.report({
                  node: callNode,
                  messageId: "schemeIndependentTest",
                  data: { title: testTitleOf(callNode, sourceCode) },
                });
              }
            }
          },
        };
      },
    },
  },
};
