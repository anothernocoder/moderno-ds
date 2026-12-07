// Feature: page Markdown actions (features/page-markdown.md). "View .md" serves
// the page's Markdown twin; "Copy Markdown" puts that same text on the clipboard.
export default async ({ page, expect, step, snap }) => {
  let twin = "";
  await step("open /en/button/", async () => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/en/button/", { waitUntil: "networkidle" });
  });
  await step("'Copy Markdown' copies the page's .md twin", async () => {
    await page.getByRole("button", { name: "Copy Markdown" }).click();
    twin = await (await page.request.get("/en/button.md")).text();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(twin);
    expect(twin).toContain("# Button");
    await snap("01-copied");
    return { chars: twin.length };
  });
  await step("'View .md' opens the same Markdown", async () => {
    await page.getByRole("link", { name: "View .md" }).click();
    await page.waitForURL(/\/en\/button\.md$/);
    expect(await page.locator("body").innerText()).toContain("# Button");
    await snap("02-view-md");
  });
};
