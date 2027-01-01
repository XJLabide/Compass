import { test, expect, type Page } from "@playwright/test";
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
});

const seedDay = (days: number, fields: Record<string, number>) =>
  seedUserDocument(uid, `daily/${daysAgo(days)}`, { localDate: daysAgo(days), ...fields });
const weight = (page: Page) => page.getByRole("region", { name: "Bodyweight" });
const sleep = (page: Page) => page.getByRole("region", { name: "Sleep" });
const mood = (page: Page) => page.getByRole("region", { name: "Mood" });
const save = (page: Page) =>
  page.getByRole("button", { name: /^(Save|Update) daily log$/ }).filter({ visible: true });

test("shows recent bodyweight, sleep and mood beside the form", async ({ page }) => {
  await seedDay(20, { bodyweightKg: 90, mood: 1 }); // Too long ago.
  await seedDay(9, { bodyweightKg: 73.3 });
  await seedDay(5, { bodyweightKg: 73, sleepHours: 6, mood: 3 });
  await seedDay(3, { sleepHours: 7.5, mood: 5 });
  await seedDay(1, { bodyweightKg: 72.8, sleepHours: 7.5, mood: 4 });
  await page.goto("/check-in");

  await expect(weight(page)).toContainText("72.8 kg", { timeout: 20_000 });
  await expect(weight(page)).toContainText(/Down 0\.5 kg since/);
  await expect(sleep(page)).toContainText("7 h");
  await expect(sleep(page)).toContainText("Average of 3 nights in the last 7");
  await expect(sleep(page).getByRole("listitem")).toHaveCount(7);
  await expect(mood(page).locator("dd")).toHaveText(["4 of 5", "5 of 5", "3 of 5"]);
  await expect(mood(page).locator("dt").first()).toHaveText("Yesterday");

  // They follow what is saved, not what is typed, and never clear the form.
  await page.getByLabel("Note").fill("Half written");
  await page.getByRole("textbox", { name: /^Bodyweight/ }).fill("72.1");
  await expect(weight(page)).toContainText("72.8 kg");
  await save(page).click();
  await expect(weight(page)).toContainText("72.1 kg");
  await expect(weight(page)).toContainText(/Down 1\.2 kg since/);
  await expect(page.getByLabel("Note")).toHaveValue("Half written");
});

test("leaves out what there is too little of", async ({ page }) => {
  await page.goto("/check-in");
  await expect(page.getByLabel("Note")).toBeVisible({ timeout: 20_000 });
  for (const card of [weight, sleep, mood]) await expect(card(page)).toHaveCount(0);

  await seedDay(4, { bodyweightKg: 73, sleepHours: 7 });
  await expect(weight(page)).toContainText(/73 kgOn /);
  await expect(weight(page).locator("svg")).toHaveCount(0);
  await expect(sleep(page)).toHaveCount(0);
});

test("a past day compares with the days before it", async ({ page }) => {
  await seedDay(6, { bodyweightKg: 75 });
  await seedDay(4, { bodyweightKg: 74, mood: 2 });
  await seedDay(1, { bodyweightKg: 70, mood: 5 });
  await page.goto(`/check-in?date=${daysAgo(3)}`);
  await expect(weight(page)).toContainText("74 kg", { timeout: 20_000 });
  await expect(weight(page)).not.toContainText("70 kg");
  await expect(mood(page).locator("dd")).toHaveText(["2 of 5"]);
});

test("the cards fit a phone, and the last one clears the save button", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone sizes only");
  for (let days = 0; days < 9; days += 1) {
    await seedDay(days, { bodyweightKg: 102.5 + days / 10, sleepHours: 7.5, mood: 3 });
  }
  await page.goto("/check-in");
  await expect(mood(page)).toBeVisible({ timeout: 20_000 });
  for (const width of [390, 360, 320]) {
    await page.setViewportSize({ width, height: 700 });
    const broken = await page.getByRole("main").evaluate((main) =>
      [...main.querySelectorAll<HTMLElement>("section *")]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return (
            box.width > 1 &&
            box.height > 1 &&
            (box.right > innerWidth + 1 || parseFloat(getComputedStyle(element).fontSize) < 12)
          );
        })
        .map((element) => element.outerHTML.slice(0, 90)),
    );
    expect(broken, `at ${width}`).toEqual([]);
    await page.evaluate(() => document.body.scrollTo(0, 1e6));
    const end = (await mood(page).boundingBox())!;
    const button = (await save(page).boundingBox())!;
    expect(end.y + end.height).toBeLessThanOrEqual(button.y);
  }
});
