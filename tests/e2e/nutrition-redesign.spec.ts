import { test, expect } from "@playwright/test";
import { signInAs } from "./fixtures/auth";

test("nutrition logging updates the daily summary", async ({ page }, testInfo) => {
  await signInAs(page, `nutrition-visual-${testInfo.project.name}-${Date.now()}@compass.test`);
  await page.goto("/nutrition");
  await expect(page.getByRole("heading", { name: "Nutrition", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Daily energy" })).toBeVisible();
  const date = page.getByLabel("Date");
  await expect(date).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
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
  await expect(logDialog.getByLabel("Portion (eggs)")).toHaveValue("1");
  await expect(logDialog.getByText("70 kcal")).toBeVisible();
  await expect(logDialog.getByText("P 6g · C 0g · F 5g")).toBeVisible();
  await expect(logDialog.getByRole("button", { name: "Add to log" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(logDialog).not.toBeVisible();
  await page.getByRole("button", { name: "Log food" }).click();
  await expect(logDialog).toBeVisible();
  await logDialog.getByRole("button", { name: "Adjust details" }).click();
  await page.getByLabel("Food name").fill("Oatmeal");
  await page.getByLabel("Calories (kcal)").fill("220");
  await page.getByRole("button", { name: "Add to log" }).click();
  await expect(logDialog).not.toBeVisible();
  await expect(page.getByText("Oatmeal")).toBeVisible();
  await expect(page.getByText("220 logged")).toBeVisible();
  await page.getByRole("button", { name: /^(Food library|Library)$/ }).click();
  await expect(page.getByRole("dialog", { name: "Food library" })).toBeVisible();
  await page.getByRole("button", { name: "Close food library" }).click();
  await expect(page.getByRole("dialog", { name: "Food library" })).not.toBeVisible();
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("heading", { name: "Food history" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Month at a glance" }).getByText("day with food logged")).toBeVisible();
  await page.locator("details summary").first().click();
  await expect(page.getByRole("region", { name: "Dated entries" }).getByText("Oatmeal")).toBeVisible();
  await page.getByRole("textbox", { name: "Find food in this month" }).fill("does-not-exist");
  await expect(page.getByText("No matching food this month")).toBeVisible();
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page.getByText("No food logged this month")).toBeVisible();
});
