import { test, expect } from "@playwright/test";
import { clearEmulators, seedUserDocument, signIn } from "./fixtures/auth";
import { seedWorkout } from "./fixtures/fitness";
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
  });
});

const seedSession = (days: number, sets: { weightKg: number; reps: number }[], exerciseId = "back-squat") =>
  seedUserDocument(uid, `sessions/done-${days}`, {
    localDate: daysAgo(days),
    date: new Date(Date.now() - days * 86_400_000),
    status: "completed",
    name: `Legs ${days}`,
    activityType: "weight_lifting",
    sets: sets.map((set, order) => ({ exerciseId, order, ...set })),
  });

test("shows the best estimate, the trend and each workout's best set", async ({ page }) => {
  await seedSession(30, [{ weightKg: 60, reps: 10 }]); // About 80.
  await seedSession(20, [{ weightKg: 90, reps: 10 }, { weightKg: 100, reps: 3 }]); // About 120.
  await seedSession(10, [{ weightKg: 75, reps: 6 }]); // About 90.
  await seedSession(200, [{ weightKg: 200, reps: 5 }]); // Too long ago to count.
  await page.goto("/exercise/back-squat");

  const block = page.getByRole("region", { name: "The most you could lift once, about" });
  await expect(block).toContainText("120kg", { timeout: 20_000 });
  await expect(block).toContainText("From 90 kg × 10");
  await expect(block).toContainText("Last time: 75 kg × 6");
  await expect(page.getByRole("region", { name: "Estimated one-rep max" })).toContainText(
    "From 80 to 90 kg over 3 workouts",
  );

  const rows = page.getByRole("region", { name: "Workouts" }).getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Legs 10");
  await expect(rows.nth(0)).not.toContainText("new best");
  await expect(rows.nth(1)).toContainText("new best");
  await expect(rows.nth(1)).toContainText("Max about 120 kg");
  await rows.nth(1).getByRole("link").click();
  await expect(page).toHaveURL(/\/workout\/done-20$/);
});

test("bodyweight sets count by reps", async ({ page }) => {
  await seedSession(9, [{ weightKg: 0, reps: 12 }, { weightKg: 0, reps: 8 }]);
  await seedSession(2, [{ weightKg: 0, reps: 10 }]);
  await page.goto("/exercise/back-squat");
  const block = page.getByRole("region", { name: "Your best set" });
  await expect(block).toContainText("12reps", { timeout: 20_000 });
  await expect(page.getByRole("region", { name: "Workouts" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText("Max about")).toHaveCount(0);
});

test("without history it says what will show here", async ({ page }) => {
  await page.goto("/exercise/back-squat");
  await expect(page.getByText("No history yet")).toBeVisible({ timeout: 20_000 });
  // The name shows even though nothing is saved for this exercise.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/squat/i);
  await expect(page.locator("a[aria-current=page]:visible")).toHaveText("Fitness");
  await page.getByRole("link", { name: "Back to Fitness" }).click();
  await expect(page).toHaveURL(/\/workout$/);
});

test("history opened mid-workout goes back to the workout", async ({ page }) => {
  await seedWorkout(uid);
  await page.goto("/workout/live");
  await page.getByRole("link", { name: "History of Back squat" }).click();
  await expect(page.getByRole("region", { name: "Workouts" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "Back to the workout" }).click();
  await expect(page).toHaveURL(/\/workout\/live$/);
  await expect(page.getByRole("button", { name: "Log set 2", exact: true })).toBeVisible();
});
