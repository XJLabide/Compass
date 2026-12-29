import { test, expect, devices } from "@playwright/test";
import {
  clearEmulators,
  completeOnboarding,
  signIn,
} from "./fixtures/auth";

// This file only runs in the mobile project (Pixel 7). The desktop project
// skips it because the bottom tab bar is `md:hidden`.
test.use({ ...devices["Pixel 7"] });

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  await signIn(page);
  await completeOnboarding(page);
});

test("primary tabs navigate", async ({ page }) => {
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "Primary" });
  await tabs.getByRole("link", { name: "Nutrition" }).click();
  await expect(page).toHaveURL(/\/nutrition$/);
  await tabs.getByRole("link", { name: "Fitness" }).click();
  await expect(page).toHaveURL(/\/fitness$/);
  await tabs.getByRole("link", { name: "Today" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await tabs.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("More tab opens the sheet, not a navigation", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^more$/i }).click();
  // Sheet exposes a dialog
  await expect(page.getByRole("dialog", { name: /more navigation/i })).toBeVisible();
  // Sheet should list secondary destinations
  await expect(page.getByRole("button", { name: /^todos$/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /^settings$/i })).toBeVisible();
});

test("More sheet navigates and closes", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^more$/i }).click();
  await page.getByRole("button", { name: /^settings$/i }).click();
  await expect(page).toHaveURL(/\/settings/);
  await expect(
    page.getByRole("dialog", { name: /more navigation/i }),
  ).not.toBeVisible();
});

test("quick capture opens from the tab bar on every page", async ({ page }) => {
  for (const path of ["/today", "/money", "/check-in"]) {
    await page.goto(path);
    await page
      .getByRole("navigation", { name: "Primary" })
      .getByRole("button", { name: "Quick capture" })
      .click();
    const sheet = page.getByRole("dialog", { name: "Quick capture" });
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  }
});

test("quick capture saves a todo", async ({ page }) => {
  await page.goto("/todos");
  await page.getByRole("button", { name: "Quick capture" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Todo" }).click();
  await sheet.getByRole("textbox").first().fill("Call the bank");
  await sheet.getByRole("button", { name: /save|add/i }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText("Call the bank")).toBeVisible();
});

test("nothing covers Nori's send button", async ({ page }) => {
  await page.goto("/nori");
  await page.getByPlaceholder(/ask nori/i).fill("Hello");
  // Trial runs every check of a real click, without sending the message.
  await page.getByRole("button", { name: "Send" }).click({ trial: true });
});
