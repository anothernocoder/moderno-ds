/**
 * A React example mounted as an island (CONTEXT.md "Island runtime"), checked
 * on the Toggle page's main Preview: it hydrates without a mismatch and answers
 * the mouse and the keyboard. The page's other demos are Svelte islands, so
 * this also proves the two runtimes share a page.
 */
import { expect, test } from "@playwright/test";

test.describe("react island — either scheme", () => {
  test("hydrates cleanly and responds to click and keyboard", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" || message.type() === "warning") problems.push(message.text());
    });

    await page.goto("/en/toggle/");
    const island = page.locator('astro-island[component-export="ToggleDemo"]');
    const toggle = island.getByRole("button", { name: "Bold" });
    // Astro drops `ssr` once the island has hydrated.
    await expect(island).not.toHaveAttribute("ssr");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await toggle.press("Space");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.press("Enter");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");

    // A Svelte island on the same page still works.
    const outline = page
      .locator('astro-island[component-url*="/toggle-variants."]')
      .getByRole("button")
      .last();
    await outline.scrollIntoViewIfNeeded();
    await expect(
      page.locator('astro-island[component-url*="/toggle-variants."]'),
    ).not.toHaveAttribute("ssr");
    await outline.click();
    await expect(outline).toHaveAttribute("aria-pressed", "true");

    expect(problems, "console errors or warnings").toEqual([]);
  });
});
