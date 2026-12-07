/* global document -- read inside page.evaluate, in the browser */
// Feature: sidebar filter (features/sidebar-filter.md). "/" focuses the filter,
// a query hides rows and collapses empty groups, Escape restores the full list.
export default async ({ page, expect, step, snap }) => {
  const filter = page.locator("[data-sidebar-filter]");
  const visibleRows = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(".sidebar [data-sidebar-item]")]
        .filter((li) => !li.hidden)
        .map((li) => li.querySelector("a")?.textContent?.trim() ?? ""),
    );
  let full = 0;

  await step("open /en/button/ and count sidebar rows", async () => {
    await page.goto("/en/button/", { waitUntil: "networkidle" });
    full = (await visibleRows()).length;
    expect(full).toBeGreaterThan(10);
    return { rows: full };
  });
  await step("'/' focuses the filter", async () => {
    await page.locator("h1").click();
    await page.keyboard.press("/");
    await expect(filter).toBeFocused();
  });
  await step("typing 'chart' leaves only chart pages", async () => {
    await page.keyboard.type("chart");
    await expect.poll(async () => (await visibleRows()).every((t) => /chart/i.test(t))).toBe(true);
    const rows = await visibleRows();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(full);
    await snap("01-filtered-chart");
    return { rows };
  });
  await step("Escape clears the filter and restores every row", async () => {
    await page.keyboard.press("Escape");
    await expect(filter).toHaveValue("");
    await expect.poll(async () => (await visibleRows()).length).toBe(full);
    await snap("02-restored");
  });
};
