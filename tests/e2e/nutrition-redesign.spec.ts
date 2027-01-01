import { test, expect } from "@playwright/test";
import { clearEmulators, seedUserDocument, signIn, signInAs } from "./fixtures/auth";
import { daysAgo } from "./fixtures/home";

test("nutrition logging updates the daily summary", async ({ page }, testInfo) => {
  await signInAs(page, `nutrition-visual-${testInfo.project.name}-${Date.now()}@compass.test`);
  await page.goto("/nutrition");
  await expect(page.getByRole("heading", { name: "Nutrition", exact: true })).toBeVisible();
  const today = page.getByRole("region", { name: "Left to eat today" });
  await expect(today).toContainText("Nothing logged yet");
  await expect(page.getByRole("region", { name: "Daily targets" })).toBeVisible();
  await expect(page.getByLabel("Past days")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await page.getByRole("button", { name: "Log food" }).click();
  const logDialog = page.getByRole("dialog", { name: "Log food" });
  await expect(logDialog).toBeVisible();
  const quickFoods = logDialog.getByRole("group", { name: "Quick foods" });
  await expect(quickFoods.getByRole("button")).toHaveText([
    "Chicken breast",
    "White cooked rice",
    "Eggs",
    "Banana",
    "Protein Powder",
  ]);
  await quickFoods.getByRole("button", { name: "Eggs" }).click();
  await expect(logDialog.getByLabel("Portion")).toHaveValue("1");
  await expect(logDialog.getByText("70 kcal")).toBeVisible();
  await expect(logDialog.getByText("P 6g · C 0g · F 5g")).toBeVisible();
  await expect(logDialog.getByRole("button", { name: "Add to log" })).toBeInViewport();
  await logDialog.getByRole("button", { name: "Breakfast" }).click();
  await page.keyboard.press("Escape");
  await expect(logDialog).not.toBeVisible();
  // Closing by accident keeps what was chosen.
  await page.getByRole("button", { name: "Log food" }).click();
  await expect(logDialog).toBeVisible();
  await logDialog.getByRole("button", { name: "Adjust details" }).click();
  await page.getByLabel("Food name").fill("Oatmeal");
  await page.getByRole("dialog").getByLabel("Calories").fill("220");
  await page.getByRole("button", { name: "Add to log" }).click();
  await expect(logDialog).not.toBeVisible();
  await expect(page.getByRole("region", { name: "Breakfast" })).toContainText("Oatmeal");
  await expect(today).toContainText(/220 of [\d,]+ kcal logged/);
  await page.getByRole("button", { name: "Food library" }).click();
  await expect(page.getByRole("dialog", { name: "Food library" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog", { name: "Food library" })).not.toBeVisible();
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("heading", { name: "Food history" })).toBeVisible();
  await expect(page.getByText("day with food logged")).toBeVisible();
  await page.locator("details summary").first().click();
  await expect(page.getByRole("region", { name: "Day by day" }).getByText("Oatmeal")).toBeVisible();
  await page.getByRole("textbox", { name: "Find a food in this month" }).fill("does-not-exist");
  await expect(page.getByText("No matching food this month")).toBeVisible();
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page.getByText("No food logged this month")).toBeVisible();
});

test("logs a meal from its own button, and a food can be deleted", async ({ page }) => {
  await clearEmulators();
  await signIn(page);
  await page.goto("/nutrition");
  await page.getByRole("button", { name: "Log dinner" }).click();
  const dialog = page.getByRole("dialog", { name: "Log food" });
  await expect(dialog.getByRole("button", { name: "Dinner" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Chicken breast" }).click();
  await dialog.getByLabel("Portion").fill("200");
  await dialog.getByRole("button", { name: "Add to log" }).click();
  const dinner = page.getByRole("region", { name: "Dinner" });
  await expect(dinner).toContainText("Chicken breast (200g)");
  await expect(dinner).toContainText("P 62g · C 0g · F 7g");

  await dinner.getByRole("button", { name: "Delete Chicken breast (200g)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("region", { name: "Left to eat today" })).toContainText("Nothing logged yet");
  await page.reload();
  await expect(page.getByRole("region", { name: "Meals", exact: true })).toBeVisible();
});

test("a saved food can be logged and then deleted from the library", async ({ page }) => {
  await clearEmulators();
  await signIn(page);
  await page.goto("/nutrition");
  await page.getByRole("button", { name: "Food library" }).click();
  await page.getByRole("button", { name: "Add a food" }).click();
  await page.getByLabel("Food name").fill("Protein shake");
  await page.getByRole("dialog").getByLabel("Calories").fill("180");
  await page.getByRole("dialog").getByLabel("Protein").fill("30");
  await page.getByRole("dialog").getByLabel("Carbs").fill("8");
  await page.getByRole("dialog").getByLabel("Fat").fill("3");
  await page.getByRole("button", { name: "Save food" }).click();
  await page.getByRole("button", { name: /^Protein shake/ }).click();
  await page.getByLabel("Servings").fill("2");
  await page.getByRole("button", { name: "Lunch" }).click();
  await page.getByRole("button", { name: "Add to log" }).click();
  const lunch = page.getByRole("region", { name: "Lunch" });
  await expect(lunch).toContainText("Protein shake (2x)");
  await expect(lunch).toContainText("360 kcal");

  await page.getByRole("button", { name: "Food library" }).click();
  await page.getByRole("button", { name: "Delete Protein shake" }).click();
  await page.getByRole("dialog", { name: /^Delete/ }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Nothing saved yet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(lunch).toContainText("Protein shake (2x)");
});

test("a past day can be changed for a week, then only viewed", async ({ page }) => {
  await clearEmulators();
  const uid = await signIn(page);
  for (const days of [2, 10]) {
    await seedUserDocument(uid, `daily/${daysAgo(days)}`, {
      localDate: daysAgo(days),
      loggedMeals: [
        {
          id: "soup",
          name: "Soup",
          calories: 300,
          proteinG: 10,
          carbsG: 40,
          fatG: 9,
          category: "lunch",
          createdAt: new Date(),
        },
      ],
    });
  }
  await page.goto(`/nutrition?date=${daysAgo(2)}`);
  await expect(page.getByRole("region", { name: "Lunch" })).toContainText("Soup");
  await expect(page.getByRole("button", { name: "Log food" })).toBeVisible();

  await page.goto(`/nutrition?date=${daysAgo(10)}`);
  await expect(page.getByRole("region", { name: "Lunch" })).toContainText("Soup");
  await expect(page.getByText("You can change the last 7 days only")).toBeVisible();
  await expect(page.getByRole("button", { name: /log|delete|library/i })).toHaveCount(0);
  await page.getByRole("link", { name: "Back to today" }).click();
  await expect(page.getByRole("region", { name: "Left to eat today" })).toBeVisible();
});
