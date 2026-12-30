import { test, expect } from "@playwright/test";
import { clearEmulators, seedUserDocument, signIn } from "./fixtures/auth";
import { daysAgo } from "./fixtures/home";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
  await seedUserDocument(uid, "profile/profile", {
    displayName: "Tester",
    unitSystem: "metric",
    timezone: "UTC",
    onboarded: true,
    nutritionSetupComplete: true,
    currency: "USD",
    routineTimeBlocks: [],
    proteinTargetG: 180,
    weeklyGainLb: 0.5,
    activeDayDate: daysAgo(0),
  });
  await seedUserDocument(uid, `daily/${daysAgo(20)}`, {
    localDate: daysAgo(20),
    bodyweightKg: 72.4,
    sleepHours: 7.5,
    mood: 4,
    waterMl: 2500,
    calories: 2240,
    proteinG: 150,
    carbsG: 260,
    loggedMeals: [
      { id: "m", name: "Rice", category: "lunch", calories: 2240, proteinG: 150, carbsG: 260, fatG: 0 },
    ],
    priorities: [
      { id: "a", title: "Send the invoice", outcome: "done" },
      { id: "b", title: "Call the bank", outcome: "partly_done" },
      { id: "c", title: "Clean the desk" },
    ],
    wins: "Finished early",
  });
  await seedUserDocument(uid, "sessions/run", {
    localDate: daysAgo(20),
    date: new Date(Date.now() - 20 * 86_400_000),
    status: "completed",
    source: "compass",
    name: "Easy Run",
    activityType: "running",
    distanceKm: 5,
    sets: [],
  });
});

test("the Daily log calendar opens an older day, with all it holds", async ({ page }) => {
  await page.goto("/check-in");
  await page.getByLabel("Past days").fill(daysAgo(20), { timeout: 20_000 });
  await expect(page).toHaveURL(new RegExp(`/history/${daysAgo(20)}$`));

  const log = page.getByRole("region", { name: "Daily log" });
  await expect(log).toContainText("72.4 kg");
  await expect(log).toContainText("7.5 hours");
  await expect(log).toContainText("4 of 5");
  await expect(log).toContainText("2,500 ml");
  await expect(log).not.toContainText("Steps"); // Never logged, so not shown as missing.
  await expect(page.getByRole("region", { name: "Food" })).toContainText("260 g");
  await expect(page.getByRole("region", { name: "What went well" })).toContainText("Finished early");
  const priorities = page.getByRole("region", { name: "Priorities" }).getByRole("listitem");
  await expect(priorities).toHaveText([
    "Send the invoiceDone",
    "Call the bankPartly done",
    "Clean the deskNot done",
  ]);
  // Too old to edit.
  await expect(page.getByRole("link", { name: "Edit daily log" })).toHaveCount(0);

  await page.getByRole("link", { name: "See the meals" }).click();
  await expect(page).toHaveURL(new RegExp(`/nutrition\\?date=${daysAgo(20)}$`));
  await page.goBack();
  await page.getByRole("region", { name: "Activity" }).getByRole("link", { name: /Easy Run/ }).click();
  await expect(page).toHaveURL(/\/fitness\/activity\/run$/);
});

test("steps from day to day, and offers editing within the week", async ({ page }) => {
  await page.goto(`/history/${daysAgo(20)}`);
  await expect(page.getByRole("region", { name: "Daily log" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Day after" }).click();
  await expect(page).toHaveURL(new RegExp(`/history/${daysAgo(19)}$`));
  await expect(page.getByText("Nothing was saved on this day.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Daily log" })).toHaveCount(0);
  await page.getByRole("button", { name: "Day before" }).click();
  await expect(page.getByRole("region", { name: "Daily log" })).toBeVisible();

  await page.goto(`/history/${daysAgo(0)}`);
  await expect(page.getByRole("button", { name: "Day before" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Day after" })).toHaveCount(0);
  await page.goto(`/history/${daysAgo(2)}`);
  await page.getByRole("link", { name: "Edit daily log" }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(new RegExp(`/check-in\\?date=${daysAgo(2)}$`));
  await page.goto("/history/2026-13-45");
  await expect(page.getByText("There is no day to show here.")).toBeVisible({ timeout: 20_000 });
});
