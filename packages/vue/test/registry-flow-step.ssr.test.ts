// @vitest-environment jsdom
/**
 * A flow swaps screens in place, so it has to do what a page load would: start
 * the new step at its top and move focus to its heading.
 *
 * It lives in the `vue-ssr` project because only that one compiles SFCs.
 */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/vue";
import CheckoutFlow from "../../../registry/flows/checkout/vue/CheckoutFlow.vue";

afterEach(cleanup);

it("opens each step at its top with the heading focused, and leaves the first alone", async () => {
  const scrolled = vi.fn();
  Element.prototype.scrollIntoView = function (options) {
    scrolled(this.tagName, options);
  };
  render(CheckoutFlow);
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
