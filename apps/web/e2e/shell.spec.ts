import { expect, test } from "@playwright/test";

test("renders Oryven shell navigation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Your media, your universe/i })).toBeVisible();
  await expect(page.getByRole("link", { name: "Library" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Discover" })).toBeVisible();
});
