// @vitest-environment jsdom
/**
 * A flow swaps screens in place, so it has to do what a page load would: start
 * the new step at its top and move focus to its heading. Its buttons also have
 * to say which step really places the order.
 */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";

// Imported by path: `registry/` has no `node_modules`, so only Vitest's aliases
// (not this package's tsc) resolve the flow's own imports.
const flowPath = "../../../registry/flows/checkout/react/checkout-flow.tsx";
const { CheckoutFlow } = (await import(/* @vite-ignore */ flowPath)) as {
  CheckoutFlow: ComponentType<{ initialStep?: string; onOrderPlaced?: () => void }>;
};
const paymentPath = "../../../registry/screens/payment/react/payment.tsx";
const { Payment } = (await import(/* @vite-ignore */ paymentPath)) as { Payment: ComponentType };

afterEach(cleanup);

it("opens each step at its top with the heading focused, and leaves the first alone", async () => {
  const scrolled = vi.fn();
  Element.prototype.scrollIntoView = function (options) {
    scrolled(this.tagName, options);
  };
  render(<CheckoutFlow />);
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

it("says Review order on the payment step and places the order only from the review", async () => {
  const placed = vi.fn();
  render(<CheckoutFlow initialStep="payment" onOrderPlaced={placed} />);
  expect(screen.queryByRole("button", { name: "Place order" })).toBeNull();

  for (const [label, value] of [
    ["Name on card", "Ada Lovelace"],
    ["Card number", "4242 4242 4242 4242"],
    ["Expiry", "12 / 30"],
    ["CVC", "123"],
  ] as const) {
    fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Review order" }));

  const placeOrder = await screen.findByRole("button", { name: "Place order" });
  expect(screen.queryByRole("button", { name: "Review order" })).toBeNull();
  expect(placed).not.toHaveBeenCalled();
  fireEvent.click(placeOrder);
  expect(placed).toHaveBeenCalledOnce();
});

it("keeps Place order on the payment screen when no label is passed", () => {
  render(<Payment />);
  expect(screen.getByRole("button", { name: "Place order" })).toBeTruthy();
});
