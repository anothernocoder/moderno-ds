/**
 * A screen has one gutter: its content starts on the same left edge as its
 * masthead. The section blocks it composes have padding of their own, which
 * the screen turns off (`--section-gutter`, registry/README.md); when that
 * fails, the content sits further in than the masthead and a phone loses width.
 */
import { expect, test } from "@playwright/test";

const SCREENS = [
  "cart",
  "shipping",
  "payment",
  "review",
  "confirmation",
  "welcome",
  "plan-select",
  "profile-setup",
  "invite-team",
  "referral-invite",
  "referral-share",
  "referral-reward",
];

/** Screens whose content starts at the top, rather than centred in the space left. */
const TOP_ALIGNED = ["cart", "shipping", "payment", "review", "confirmation"];

test.describe("screen gutter — either scheme", () => {
  for (const slug of SCREENS) {
    test(`${slug} starts its content on the masthead's edge`, async ({ page }) => {
      await page.goto(`/en/${slug}/`, { waitUntil: "networkidle" });
      const preview = page.locator(".preview-panel--demo").first();
      await preview.scrollIntoViewIfNeeded();
      await preview.locator("astro-island:not([ssr])").first().waitFor({ state: "attached" });
      await preview.locator('[data-demo-tab="phone"]').click();

      const edges = await preview.locator(`.moderno-screen-${slug} > div`).evaluate((layout) => {
        const [masthead, content] = [...layout.children] as [HTMLElement, HTMLElement];
        const scale = layout.getBoundingClientRect().width / (layout as HTMLElement).offsetWidth;
        const boxes = [...content.querySelectorAll("h1, h2, p, img, input, [data-scope='card']")]
          .map((el) => el.getBoundingClientRect())
          .filter((box) => box.width > 1 && box.height > 1);
        const start = masthead.getBoundingClientRect();
        return {
          inset: (Math.min(...boxes.map((box) => box.left)) - start.left) / scale,
          gap: (Math.min(...boxes.map((box) => box.top)) - start.bottom) / scale,
        };
      });

      expect(Math.abs(edges.inset), `content is ${edges.inset}px in`).toBeLessThanOrEqual(1);
      if (TOP_ALIGNED.includes(slug)) expect(edges.gap).toBeLessThanOrEqual(33);
    });
  }
});
