// Feature: search (features/search.md). Opens ⌘K search on a component page,
// queries the built Pagefind index, follows a result, and checks the es bundle.
export default async ({ page, expect, step, snap }) => {
  const dialog = page.locator("[data-search-dialog]");
  const input = page.locator("[data-search-input]");
  const results = page.locator("[data-search-result]");

  await step("open /en/button/", async () => {
    await page.goto("/en/button/", { waitUntil: "networkidle" });
    await expect(page.locator("h1")).toHaveText("Button");
  });
  await step("Ctrl+K opens the search dialog, focused and empty", async () => {
    await page.locator("h1").click();
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await expect(input).toBeFocused();
    await expect(page.locator("[data-search-empty]")).toBeVisible();
  });
  await step("typing 'Checkbox' lists results grouped by page", async () => {
    await input.fill("Checkbox");
    await expect.poll(() => results.count()).toBeGreaterThan(0);
    await expect(page.locator(".search-group-title").first()).toHaveText("Checkbox");
    await expect(results.first()).toHaveAttribute("aria-selected", "true");
    await snap("01-results");
    return { results: await results.count() };
  });
  await step("Enter follows the highlighted result to /en/checkbox/", async () => {
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/en\/checkbox\/?$/);
    await expect(page.locator("h1")).toHaveText("Checkbox");
    await snap("02-checkbox-page");
  });
  await step("a nonsense query shows the no-results state", async () => {
    await page.locator("[data-search-trigger]").click();
    await input.click();
    await page.keyboard.type("zzz-nothing-matches-zzz");
    await expect(page.locator("[data-search-no-results]")).toBeVisible();
    await expect(results).toHaveCount(0);
    await snap("03-no-results");
  });
  await step("Escape clears the query first, a second Escape closes the dialog", async () => {
    await page.keyboard.press("Escape"); // type="search": native clear
    await expect(input).toHaveValue("");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("[data-search-trigger]")).toBeFocused();
  });
  await step("es locale searches its own bundle", async () => {
    await page.goto("/es/button/", { waitUntil: "networkidle" });
    await page.locator("[data-search-trigger]").click();
    await expect(input).toHaveAttribute("placeholder", "Buscar en la documentación…");
    await input.fill("Checkbox");
    await expect.poll(() => results.count()).toBeGreaterThan(0);
    await expect(results.first()).toHaveAttribute("href", /\/es\/checkbox\/?$/);
    await snap("04-es-results");
  });
};
