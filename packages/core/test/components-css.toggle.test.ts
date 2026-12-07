import { describe, expect, it } from "vitest";
import { parsePartial, prop, ruleDecls } from "./stylesheet.ts";

/** Toggle and ToggleGroup share their button rules, so they share one partial. */
const root = parsePartial("toggle");

/*
 * Toggle's root and ToggleGroup's items are native <button>s, so the UA
 * `buttonface` fill leaks through unless cleared (a toggle at rest has no fill
 * of its own).
 */
describe("@moderno-ui/core components.css — Toggle and ToggleGroup buttons override the native defaults", () => {
  for (const button of [
    `[data-scope="toggle"][data-part="root"]`,
    `[data-scope="toggle-group"][data-part="item"]`,
  ]) {
    it(`clears the UA button fill on ${button}`, () => {
      expect(prop(ruleDecls(root, button), "background-color")).toBe("transparent");
    });
  }
});
