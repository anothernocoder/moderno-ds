/**
 * Every flow opens a step the way a page load would: scrolled to its top, with
 * its heading focused. A flow swaps screens in place, so without this the new
 * step keeps the old one's scroll position and focus falls back to `<body>`.
 *
 * Walked in the phone frame, the shortest window, where the first step of each
 * flow has to be scrolled to reach its button.
 */
import { expect, test, type Locator } from "@playwright/test";

const FLOWS: { slug: string; advance: (flow: Locator) => Promise<void>; next: string }[] = [
  {
    slug: "auth",
    advance: (flow) => flow.getByRole("link", { name: "Forgot your password?" }).click(),
    next: "forgot-password",
  },
  {
    slug: "checkout",
    advance: (flow) => flow.getByRole("button", { name: "Checkout", exact: true }).click(),
    next: "shipping",
  },
  {
    slug: "onboarding",
    advance: async (flow) => {
      await flow.getByRole("button", { name: "Continue" }).click();
      await expect(flow.locator(".moderno-screen-profile-setup")).toHaveCount(1);
      await flow.locator('input[name="fullName"]').fill("Ada Lovelace");
      await flow.locator('input[name="email"]').fill("ada@example.com");
      await flow.getByRole("button", { name: "Save changes" }).click();
    },
    next: "plan-select",
  },
  {
    slug: "referral",
    advance: (flow) => flow.getByRole("button", { name: "Not now" }).click(),
    next: "referral-share",
  },
];

test.describe("flow step start — either scheme", () => {
  for (const { slug, advance, next } of FLOWS) {
    test(`${slug} opens ${next} at its top with the heading focused`, async ({ page }) => {
      await page.goto(`/en/${slug}/`, { waitUntil: "networkidle" });
      const preview = page.locator(".preview-panel--demo").first();
      await preview.scrollIntoViewIfNeeded();
      await preview.locator("astro-island:not([ssr])").first().waitFor({ state: "attached" });
      await preview.locator('[data-demo-tab="phone"]').click();
      const flow = preview.locator(`.moderno-flow-${slug}`);

      await advance(flow);
      await expect(flow.locator(`.moderno-screen-${next}`)).toHaveCount(1);

      // `getByRole("heading", { level: 1 })` misses an `<h2 aria-level="1">`.
      await expect(flow.locator('h1, [aria-level="1"]')).toBeFocused();
      const scrolled = await preview
        .locator(".screen-window")
        .evaluate((window) =>
          [window, ...window.querySelectorAll("*")].map((el) => el.scrollTop).filter(Boolean),
        );
      expect(scrolled, "nothing in the window stays scrolled").toEqual([]);
    });
  }
});
