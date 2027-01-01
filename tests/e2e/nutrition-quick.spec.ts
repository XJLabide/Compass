import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, readFirestoreFields, seedUserDocument, signIn } from "./fixtures/auth";
import { daysAgo } from "./fixtures/home";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

const food = (name: string, calories: number, category = "lunch") => ({
  id: `${name}-${category}`,
  name,
  calories,
  proteinG: 20,
  carbsG: 30,
  fatG: 5,
  category,
  createdAt: new Date(),
});
const seedDay = (days: number, ...loggedMeals: ReturnType<typeof food>[]) =>
  seedUserDocument(uid, `daily/${daysAgo(days)}`, { localDate: daysAgo(days), loggedMeals });

const quick = (page: Page) => page.locator("section[aria-labelledby=quick-foods-heading]");

async function savedFood(page: Page, days = 0) {
  const fields = (await readFirestoreFields(page, `users/${uid}/daily/${daysAgo(days)}`)) as unknown as
    | {
        calories?: { integerValue?: string };
        loggedMeals?: {
          arrayValue: { values?: { mapValue: { fields: Record<string, { stringValue: string }> } }[] };
        };
      }
    | undefined;
  return {
    calories: Number(fields?.calories?.integerValue ?? 0),
    foods: (fields?.loggedMeals?.arrayValue.values ?? []).map(
      ({ mapValue }) => `${mapValue.fields.category.stringValue}: ${mapValue.fields.name.stringValue}`,
    ),
  };
}

test("foods eaten most often lately log with one tap, and can be undone", async ({ page }) => {
  await seedDay(20, food("Too long ago", 999), food("Too long ago", 999, "dinner"));
  await seedDay(5, food("Greek yogurt", 150), food("Rice bowl", 600));
  await seedDay(3, food("greek yogurt", 160), food("Soup", 300));
  await seedDay(2, food("Toast", 90), food("Apple", 80), food("Pear", 70));
  await page.goto("/nutrition");

  const rows = quick(page).getByRole("listitem");
  await expect(quick(page).getByRole("heading", { name: "Log again" })).toBeVisible({ timeout: 20_000 });
  await expect(rows).toHaveCount(4);
  // The most frequent first, with its latest numbers.
  await expect(rows.first()).toContainText("greek yogurt160 kcal, 20 g protein");
  await expect(quick(page)).not.toContainText("Too long ago");

  await quick(page).getByRole("combobox", { name: "Add to" }).selectOption("Dinner");
  // An accidental double tap adds it once.
  await quick(page).getByRole("button", { name: "Add greek yogurt" }).dblclick();
  await expect(page.getByText("greek yogurt added to Dinner.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Dinner" })).toContainText("greek yogurt");
  await expect.poll(() => savedFood(page)).toEqual({ calories: 160, foods: ["dinner: greek yogurt"] });

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await expect.poll(() => savedFood(page)).toEqual({ calories: 0, foods: [] });
});

test("without any history it offers common foods, then saved ones", async ({ page }) => {
  await page.goto("/nutrition");
  await expect(quick(page).getByRole("heading", { name: "Quick add" })).toBeVisible({ timeout: 20_000 });
  await expect(quick(page).getByRole("listitem").first()).toContainText("Chicken breast (100g)");
  await expect(page.getByRole("button", { name: "Copy yesterday" })).toHaveCount(0);

  await page.getByRole("button", { name: "Food library" }).click();
  await page.getByRole("button", { name: "Add a food" }).click();
  await page.getByLabel("Food name").fill("Protein shake");
  await page.getByRole("dialog").getByLabel("Calories").fill("180");
  for (const macro of ["Protein", "Carbs", "Fat"]) {
    await page.getByRole("dialog").getByLabel(macro).fill("10");
  }
  await page.getByRole("button", { name: "Save food" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: /^Protein shake/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(quick(page).getByRole("heading", { name: "Log again" })).toBeVisible();
  await expect(quick(page).getByRole("listitem")).toHaveCount(1);
  await expect(quick(page)).toContainText("Protein shake");
});

test("yesterday's meals are copied, except those already logged", async ({ page }) => {
  await seedDay(1, food("Oats", 380, "breakfast"), food("Coffee", 60, "breakfast"), food("Curry", 700, "dinner"));
  await seedDay(0, food("Eggs", 140, "breakfast"));
  await page.goto("/nutrition");
  await page.getByRole("button", { name: "Copy yesterday" }).click({ timeout: 20_000 });
  const dialog = page.getByRole("dialog", { name: "Copy yesterday" });
  const breakfast = dialog.getByRole("checkbox", { name: "Breakfast, 440 kcal" });
  await expect(breakfast).not.toBeChecked();
  await expect(dialog).toContainText("You already logged this meal.");
  await expect(dialog.getByRole("checkbox", { name: "Dinner, 700 kcal" })).toBeChecked();
  await expect(dialog.getByRole("button", { name: "Copy 1 food, 700 kcal" })).toBeEnabled();
  await breakfast.click();
  await dialog.getByRole("button", { name: "Copy 3 foods, 1,140 kcal" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("3 foods copied.")).toBeVisible();
  await expect
    .poll(async () => (await savedFood(page)).foods)
    .toEqual(["breakfast: Eggs", "breakfast: Oats", "breakfast: Coffee", "dinner: Curry"]);
  // Yesterday itself is untouched, and one undo takes all three back.
  expect((await savedFood(page, 1)).foods).toHaveLength(3);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await savedFood(page)).foods).toEqual(["breakfast: Eggs"]);
});

test("a day that can only be read offers neither", async ({ page }) => {
  await seedDay(11, food("Soup", 300));
  await seedDay(10, food("Rice", 200));
  await page.goto(`/nutrition?date=${daysAgo(10)}`);
  await expect(page.getByRole("region", { name: "Lunch" })).toContainText("Rice", { timeout: 20_000 });
  await expect(quick(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Copy/ })).toHaveCount(0);
});

test("a usual food can be logged offline", async ({ page, context }) => {
  await seedDay(1, food("Greek yogurt", 150));
  await page.goto("/nutrition");
  const add = quick(page).getByRole("button", { name: "Add Greek yogurt" });
  await expect(add).toBeVisible({ timeout: 20_000 });
  await context.setOffline(true);
  await add.click();
  await expect(page.getByRole("region", { name: "Left to eat today" })).toContainText("150 of");
  await context.setOffline(false);
  await expect.poll(async () => (await savedFood(page)).foods.length, { timeout: 20_000 }).toBe(1);
});
