/**
 * A flow swaps screens in place, so it has to do what a page load would: start
 * the new step at its top and move focus to its heading.
 */
import { resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import type { Component } from "solid-js";

// Imported by path: `registry/` has no `node_modules`, so only Vitest's aliases
// (not this package's tsc) resolve the flow's own imports.
const flowPath = resolve(
  import.meta.dirname,
  "../../../registry/flows/checkout/solid/checkout-flow.tsx",
);
const { CheckoutFlow } = (await import(/* @vite-ignore */ flowPath)) as {
  CheckoutFlow: Component;
};

afterEach(cleanup);

it("opens each step at its top with the heading focused, and leaves the first alone", async () => {
  const scrolled = vi.fn();
  Element.prototype.scrollIntoView = function (options) {
    scrolled(this.tagName, options);
  };
  render(() => <CheckoutFlow />);
  expect(document.activeElement).toBe(document.body);
  expect(scrolled).not.toHaveBeenCalled();

  // A block's title raised with `aria-level`, then a plain `<h1>`.
  await fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
  await waitFor(() => expect(document.activeElement?.textContent).toBe("Shipping details"));
  expect(scrolled).toHaveBeenLastCalledWith("HEADER", { block: "nearest" });

  await fireEvent.click(screen.getByRole("button", { name: "Back to cart" }));
  await waitFor(() => expect(document.activeElement?.textContent).toBe("Your cart"));
  expect(scrolled).toHaveBeenCalledTimes(2);
});
