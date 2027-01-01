import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, signIn } from "./fixtures/auth";
import { seedGoals } from "./fixtures/goals";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

const area = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("creates a life-area goal with automatic and manual signals", async ({ page }) => {
  await page.goto("/goals");
  await expect(page.getByRole("heading", { name: "Goals", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^new goal$/i }).click();

  const dialog = page.getByRole("dialog", { name: /new goal/i });
  await expect(dialog.getByText("Step 1 of 5: Area")).toBeVisible();
  const next = async (step: string) => {
    await dialog.getByRole("button", { name: /^next$/i }).click();
    await expect(dialog.getByText(step)).toBeVisible();
  };
  await next("Step 2 of 5: Goal");
  await dialog.getByLabel("Goal", { exact: true }).fill("Reach 70 kg");
  await next("Step 3 of 5: Main number");
  await page.locator("#primary-metric-source").selectOption("bodyweight");
  await page.locator("#primary-metric-target").fill("70");
  await next("Step 4 of 5: Second number");
  await page.locator("#supporting-metric-source").selectOption("workouts_per_week");
  await page.locator("#supporting-metric-target").fill("4");
  await next("Step 5 of 5: Finish");
  await dialog.getByLabel("First milestone").fill("Plan the next block");
  await expect(dialog.getByText("At least 4 a week")).toBeVisible();
  await page.waitForTimeout(400);
  await dialog.getByTestId("create-goal-submit").click();
  await expect(dialog).toBeHidden();

  await expect(
    page.getByRole("region", { name: "Next steps" }).getByRole("checkbox"),
  ).toHaveAccessibleName("Plan the next block");
  await area(page, "Fitness").getByRole("button", { name: /Reach 70 kg/ }).click();
  const goal = page.getByRole("dialog", { name: "Reach 70 kg" });
  await expect(goal.getByText("Bodyweight")).toBeVisible();
  await expect(goal.getByText("Workouts per week")).toBeVisible();
  await expect(goal.getByRole("checkbox", { name: "Plan the next block" })).toBeVisible();
});

test("a goal can start in an area with a name alone, without a target of zero", async ({
  page,
}) => {
  await seedGoals(uid);
  await page.goto("/goals");
  await page.getByRole("button", { name: "Add routines goal" }).click();
  const dialog = page.getByRole("dialog", { name: "New goal" });
  await expect(dialog.getByText("Step 2 of 5: Goal")).toBeVisible();
  await dialog.getByLabel("Goal", { exact: true }).fill("Read every day");
  for (let step = 0; step < 3; step += 1) {
    await dialog.getByRole("button", { name: "Next" }).click();
  }
  // A double tap on the last Next must not create the goal, so it waits a moment.
  await page.waitForTimeout(400);
  await dialog.getByRole("button", { name: "Create goal" }).click();
  await area(page, "Routines").getByRole("button", { name: /Read every day/ }).click();
  await expect(page.getByRole("dialog", { name: "Read every day" })).not.toContainText("Target");
});

test("what is typed on the empty page starts the form", async ({ page }) => {
  await page.goto("/goals");
  await expect(page.getByRole("region", { name: "How goals stay on track" })).toBeVisible();
  await page.getByLabel("Your goal").fill("Save a buffer");
  await page.getByLabel("Your goal").press("Enter");
  const dialog = page.getByRole("dialog", { name: "New goal" });
  await dialog.getByRole("button", { name: /^Finances/ }).click();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByLabel("Goal", { exact: true })).toHaveValue("Save a buffer");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test.describe("with goals", () => {
  test.beforeEach(async ({ page }) => {
    await seedGoals(uid);
    await page.goto("/goals");
  });

  test("the most urgent goal leads, and its next step can be ticked", async ({ page }) => {
    const block = page.getByRole("region", { name: "Finish the course", exact: true });
    await expect(block).toContainText("1of 3 milestones");
    await expect(block).toContainText("20 days left. Next step: Finish the course: module 2");
    await page.getByRole("checkbox", { name: "Finish the course: module 2" }).click();
    await expect(block).toContainText("2of 3 milestones");
    await expect(block).toContainText("Next step: Take the exam");
  });

  test("every goal in an area is listed, measured where it can be", async ({ page }) => {
    await expect(area(page, "Fitness")).toContainText("0 of 4 workouts this week");
    const personal = area(page, "Personal");
    await expect(personal.getByRole("button", { name: /Finish the course/ })).toBeVisible();
    await expect(personal.getByRole("button", { name: /Launch a side project/ })).toContainText(
      "On track",
    );
    await expect(personal.getByRole("button", { name: /Read six books/ })).toContainText("For later");
    await expect(page.getByRole("region", { name: "Finished goals" })).toContainText(
      "Pay off the phone",
    );
  });

  test("a goal's status and state can change, and it can come back", async ({ page }) => {
    await area(page, "Personal").getByRole("button", { name: /Launch a side project/ }).click();
    const dialog = page.getByRole("dialog", { name: "Launch a side project" });
    await dialog.getByLabel("How it is going").selectOption("behind");
    await expect(dialog.getByLabel("When")).toBeEnabled();
    await dialog.getByLabel("When").selectOption("completed");
    await page.keyboard.press("Escape");
    const finished = page.getByRole("region", { name: "Finished goals" });
    await finished.getByRole("button", { name: /Launch a side project/ }).click();
    await dialog.getByLabel("When").selectOption("active");
    await page.keyboard.press("Escape");
    await expect(
      area(page, "Personal").getByRole("button", { name: /Launch a side project/ }),
    ).toContainText("Behind");
  });

  test("deleting a goal asks first", async ({ page }) => {
    const row = area(page, "Personal").getByRole("button", { name: /Read six books/ });
    await row.click();
    await page.getByRole("button", { name: "Delete goal" }).click();
    const confirm = page.getByRole("dialog", { name: /^Delete "Read six books"/ });
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).toBeHidden();
    await page.getByRole("button", { name: "Delete goal" }).click();
    await confirm.getByRole("button", { name: "Delete goal" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(row).toHaveCount(0);
  });
});
