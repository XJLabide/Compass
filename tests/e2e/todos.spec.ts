import { test, expect } from "@playwright/test";
import {
  clearActiveDay,
  clearEmulators,
  completeOnboarding,
  signIn,
} from "./fixtures/auth";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
  await completeOnboarding(page);
  await page.goto("/todos");
});

test("add a todo and see it in the list", async ({ page }) => {
  await page.getByPlaceholder(/add a task/i).fill("Buy milk");
  await page.getByRole("button", { name: /^add$/i }).click();
  await expect(page.getByText("Buy milk")).toBeVisible();
});

test("toggle a todo to done", async ({ page }) => {
  await page.getByPlaceholder(/add a task/i).fill("Read for 20 min");
  await page.getByRole("button", { name: /^add$/i }).click();
  await expect(page.getByText("Read for 20 min")).toBeVisible();

  // Tap the row to toggle done.
  await page.getByText("Read for 20 min").click();

  // Completed todos sink into a divider labeled "Done" with a count.
  // Waiting for that divider proves the toggle wrote.
  await expect(page.getByText(/^done$/i)).toBeVisible({ timeout: 5_000 });
});

test("Routines tab opens via the tab control", async ({ page }) => {
  await page.getByRole("tab", { name: /routines/i }).click();
  await expect(page).toHaveURL(/tab=routines/);
  await expect(page.getByPlaceholder(/new routine/i)).toBeVisible();
});

test("add a routine with custom schedule", async ({ page }) => {
  await page.getByRole("tab", { name: /routines/i }).click();
  await page.getByPlaceholder(/new routine/i).fill("Drink water");
  // Default selection is "Daily" — leave it.
  await page.getByRole("button", { name: /^add$/i }).click();
  await expect(page.getByText("Drink water")).toBeVisible();
});

test("without a day in progress, todos stay usable and point to Today", async ({ page }) => {
  await clearActiveDay(uid);

  const notice = page.getByRole("region", { name: "No day in progress" });
  await expect(notice).toBeVisible();
  await page.getByPlaceholder(/add a task/i).fill("Buy milk");
  await page.getByRole("button", { name: /^add$/i }).click();
  await expect(page.getByText("Buy milk")).toBeVisible();

  await notice.getByRole("link", { name: "Go to Today" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("button", { name: "Start my day" })).toBeVisible();
});

test("without a day in progress, saved spending and earlier days stay open", async ({ page }) => {
  await clearActiveDay(uid);
  const notice = page.getByRole("region", { name: "No day in progress" });
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

  await page.goto("/money");
  await expect(notice).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent Transactions" })).toBeVisible();

  await page.goto("/nutrition");
  await expect(notice).toBeVisible();
  await page.goto(`/nutrition?date=${yesterday}`);
  await expect(page.getByRole("button", { name: /log food/i }).first()).toBeVisible();
  await expect(notice).toBeHidden();

  await page.goto("/check-in");
  await expect(notice).toBeVisible();
  await page.goto(`/check-in?date=${yesterday}`);
  await expect(page.getByRole("textbox").first()).toBeVisible();
  await expect(notice).toBeHidden();
});
