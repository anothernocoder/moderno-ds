import { describe, expect, it } from "vitest";
import { parsePartial, prop, ruleDecls } from "./stylesheet.ts";

describe("@moderno-ui/core components.css — Skeleton", () => {
  it("keeps a circle round in a row that stretches its items", () => {
    const circle = ruleDecls(
      parsePartial("skeleton"),
      `[data-scope="skeleton"][data-shape="circle"]`,
    );
    expect(prop(circle, "aspect-ratio")).toBe("1");
    // An `auto` height would be stretched to the row's, against the ratio.
    expect(prop(circle, "height")).toBe("fit-content");
  });
});
