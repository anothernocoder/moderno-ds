/* global document, getComputedStyle, localStorage -- read inside page.evaluate, in the browser */
// Feature: light/dark toggle (features/color-scheme.md). The toggle flips the
// <html> class, recolours the page, and the choice survives a reload.
export default async ({ page, expect, step, snap }) => {
  const toggle = page.locator("[data-theme-toggle]");
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  let lightBg = "";

  await step("open /en/button/ in light mode", async () => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/en/button/", { waitUntil: "networkidle" });
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    lightBg = await bg();
    await snap("01-light");
    return { bodyBackground: lightBg };
  });
  await step("click the toggle: html gets .dark and the background changes", async () => {
    await toggle.click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    const darkBg = await bg();
    expect(darkBg).not.toBe(lightBg);
    await snap("02-dark");
    return { bodyBackground: darkBg };
  });
  await step("reload: dark is remembered", async () => {
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    return { stored: await page.evaluate(() => localStorage.getItem("moderno-scheme")) };
  });
};
