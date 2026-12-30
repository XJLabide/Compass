import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, seedUserDocument, signIn } from "./fixtures/auth";
import { daysAgo } from "./fixtures/home";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

const seedDay = (days: number, calories: number) =>
  seedUserDocument(uid, `daily/${daysAgo(days)}`, {
    localDate: daysAgo(days),
    calories,
    loggedMeals:
      calories > 0
        ? [
            {
              id: `food-${days}`,
              name: `Meal ${days}`,
              calories,
              proteinG: 20,
              carbsG: 30,
              fatG: 5,
              category: "lunch",
              createdAt: new Date(),
            },
          ]
        : [],
  });
const week = (page: Page) => page.locator("section[aria-labelledby=calorie-week-heading]");

test("shows seven days, and an average of the finished ones with food", async ({ page }) => {
  await seedDay(8, 9000); // Outside the week.
  await seedDay(6, 1800);
  await seedDay(4, 2000);
  await seedDay(3, 0); // Opened, but nothing eaten.
  await seedDay(1, 2500);
  await seedDay(0, 400); // Not over yet.
  await page.goto("/nutrition");

  await expect(week(page).getByRole("heading", { name: "This week" })).toBeVisible({ timeout: 20_000 });
  await expect(week(page)).toContainText("Average 2,100 kcal a day. The dashed line is your 2,000 target.");
  const bars = week(page).getByRole("listitem").getByRole("link");
  await expect(bars).toHaveCount(7);
  await expect(bars.nth(0)).toHaveAccessibleName(/: 1,800 kcal$/);
  await expect(bars.nth(3)).toHaveAccessibleName(/: nothing logged$/);
  await expect(bars.nth(6)).toHaveAccessibleName("Today: 400 kcal");

  // The highest bar passes the target line, and the others stay under it.
  const line = (await week(page).locator(".border-dashed").boundingBox())!.y;
  const topOf = async (index: number) =>
    (await bars.nth(index).locator("span span").boundingBox())!.y;
  expect(await topOf(5)).toBeLessThan(line);
  expect(Math.abs((await topOf(2)) - line)).toBeLessThan(2); // Exactly on target.
  expect(await topOf(0)).toBeGreaterThan(line);

  await bars.nth(5).click();
  await expect(page).toHaveURL(new RegExp(`date=${daysAgo(1)}$`));
  await expect(page.getByRole("region", { name: "Lunch" })).toContainText("Meal 1");
  // On a past day the week ends there, and that day counts.
  await expect(week(page).getByRole("heading", { name: /^The week up to/ })).toBeVisible();
  await expect(week(page)).toContainText("Average 2,100 kcal");
});

test("waits for three finished days, and follows what is logged", async ({ page }) => {
  await seedDay(2, 2000);
  await seedDay(1, 2000);
  await seedDay(0, 900);
  await page.goto("/nutrition");
  await expect(page.getByRole("region", { name: "Lunch" })).toContainText("Meal 0", { timeout: 20_000 });
  await expect(week(page)).toHaveCount(0);

  await seedDay(3, 1400);
  await expect(week(page)).toContainText("Average 1,800 kcal");
  await page.getByRole("button", { name: "Add Meal 1" }).click();
  await expect(week(page).getByRole("link", { name: "Today: 2,900 kcal" })).toBeVisible();
  await expect(week(page)).toContainText("Average 1,800 kcal");
});
