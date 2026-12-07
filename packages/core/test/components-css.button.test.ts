import { describe, expect, it } from "vitest";
import { parsePartial, prop, ruleDecls } from "./stylesheet.ts";

const root = parsePartial("button");

/*
 * Button is a plain native <button> in every binding — no Ark machine — so the
 * UA grey `buttonface` fill leaks through on `ghost` unless cleared here.
 */
describe("@moderno-ui/core components.css — Button overrides the native defaults", () => {
  const BUTTON = `[data-scope="button"][data-part="root"]`;

  it("clears the UA button fill on the root, so ghost is transparent anywhere", () => {
    expect(prop(ruleDecls(root, BUTTON), "background-color")).toBe("transparent");
  });
});
