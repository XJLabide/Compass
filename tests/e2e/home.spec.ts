import { test, expect } from "@playwright/test";
import { clearEmulators, seedUserDocument, signIn } from "./fixtures/auth";
import { daysAgo, seedBusyHome } from "./fixtures/home";

test.describe("Home", () => {
  let uid: string;

  test.beforeEach(async ({ page }) => {
    await clearEmulators();
    uid = await signIn(page);
  });

  test("with no data it says where to start and what will appear", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Log your first day" })).toBeVisible();
    const setup = page.getByRole("region", { name: "Set up Compass" });
    await expect(setup.getByRole("link", { name: /Set a budget/ })).toHaveAttribute(
      "href",
      "/money",
    );
    await expect(page.getByRole("region", { name: "Appears as you log" })).toContainText(
      "0 of 3 weigh-ins",
    );
    for (const name of ["This week", "Trends", "Activity", "Volume by muscle", "Recent PRs"]) {
      await expect(page.getByRole("region", { name })).toHaveCount(0);
    }

    await page.getByRole("link", { name: "Open daily log" }).click();
    await expect(page).toHaveURL(/\/check-in/);
  });

  test("with data every part shows its numbers", async ({ page }) => {
    test.slow(); // Saves many entries first.
    await seedBusyHome(uid);
    await page.goto("/");

    const streak = page.getByRole("region", { name: "Current streak" });
    await expect(streak).toContainText("12days");
    await expect(streak).toContainText("Best streak 43 days");
    await expect(streak).toContainText("13 logged");
    await expect(streak).toContainText("Logged for today");

    const week = page.getByRole("region", { name: "This week" });
    await expect(week).toContainText("7.5 h");
    await expect(week).toContainText("-0.31 lb a week, goal +0.50 lb a week");
    await expect(week).toContainText("Away from your goal");
    // Twelve days ago has no log, and even days reach the 180 g target.
    await expect(week).toContainText("Protein logged13 days");
    await expect(week).toContainText("Protein target met6 days");

    await expect(page.getByRole("region", { name: "Projects" })).toContainText(
      "Portfolio site1 of 2",
    );
    const finances = page.getByRole("region", { name: "Finances" });
    await expect(finances).toContainText("In$48,000");
    await expect(finances).toContainText("Net$26,650");

    const trends = page.getByRole("region", { name: "Trends" });
    await expect(trends.getByRole("region")).toHaveCount(4);
    await expect(trends.getByRole("region", { name: "Bodyweight" })).toContainText("158.7 lb");
    await expect(
      page.getByRole("img", { name: "55 days with a daily log and 8 with a workout" }),
    ).toBeVisible();
    // Five workouts in 30 days, 1,000 kg for the chest in each.
    await expect(page.getByRole("region", { name: "Volume by muscle" })).toContainText(
      "Chest11,023 lb",
    );
    await expect(
      page.getByRole("region", { name: "Recent PRs" }).getByRole("link", { name: /Deadlift/ }),
    ).toContainText("220.5 lb × 5");
    await expect(page.getByRole("region", { name: "Appears as you log" })).toHaveCount(0);
  });

  test("a streak up to yesterday still counts while today is not logged", async ({ page }) => {
    for (const days of [1, 2, 3]) {
      await seedUserDocument(uid, `daily/${daysAgo(days)}`, {
        localDate: daysAgo(days),
        mood: 4,
      });
    }
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Streak up to yesterday" })).toContainText(
      "3days",
    );
  });

  test("a todo ticked here stays in place and can be undone", async ({ page }) => {
    await seedUserDocument(uid, "todos/invoice", { title: "Send invoice", done: false });
    await page.goto("/");
    const todo = page
      .getByRole("region", { name: "Todos" })
      .getByRole("checkbox", { name: "Send invoice" });
    await todo.click();
    await expect(todo).toBeChecked();
    await expect(todo).not.toHaveAttribute("aria-disabled", "true");
    await todo.click();
    await expect(todo).not.toBeChecked();
  });
});
