/* global localStorage -- read inside page.evaluate, in the browser */
// Feature: framework selector (features/framework-select.md). One choice switches
// every Preview source and the Install command, and survives a full navigation.
export default async ({ page, expect, step, snap }) => {
  const main = () => page.locator(".preview").first();
  const pick = (label) =>
    page.locator("[data-framework-select] .framework-option", { hasText: label }).click();

  await step("open /en/button/ with a clean profile: React is the default", async () => {
    await page.goto("/en/button/", { waitUntil: "networkidle" });
    await expect(page.getByRole("radio", { name: "React" })).toBeChecked();
    await expect(main().locator(".preview-source[data-fw='react']")).toBeVisible();
    await snap("01-default-react");
  });
  await step("choose Vue: Preview source and Install command both switch", async () => {
    await pick("Vue");
    await expect(main().locator(".preview-source[data-fw='vue']")).toBeVisible();
    await expect(main().locator(".preview-source[data-fw='react']")).toBeHidden();
    await expect(page.locator(".install-panel--bun [data-fw='vue']")).toContainText(
      "@moderno-ui/vue",
    );
    await snap("02-vue");
    return { stored: await page.evaluate(() => localStorage.getItem("moderno-framework")) };
  });
  await step("full navigation to a block page keeps Vue on every Preview", async () => {
    await page.goto("/en/alert-list/", { waitUntil: "networkidle" });
    await expect(page.getByRole("radio", { name: "Vue" })).toBeChecked();
    const previews = await page.locator(".preview").all();
    for (const p of previews)
      await expect(p.locator(".preview-source[data-fw='vue']")).toBeVisible();
    await snap("03-alert-list-vue");
    return { previews: previews.length };
  });
};
