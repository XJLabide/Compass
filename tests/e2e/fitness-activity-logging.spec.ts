import { test, expect } from "@playwright/test";
import { clearEmulators, seedUserDocument, signIn } from "./fixtures/auth";
import { seedActivity, seedProgram } from "./fixtures/fitness";
import { daysAgo } from "./fixtures/home";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

test("logs a run from Fitness", async ({ page }) => {
  await page.goto("/fitness");
  await page.getByRole("button", { name: "Log run" }).click();

  const dialog = page.getByRole("dialog", { name: "Log run" });
  await dialog.getByLabel("Distance").fill("3.2");
  await dialog.getByLabel("Duration").fill("22");
  await expect(dialog.getByText("Average pace 6:53 /km")).toBeVisible();
  await dialog.getByRole("button", { name: "Log run" }).click();

  await expect(dialog).toBeHidden();
  const recent = page.getByRole("region", { name: "Recent activity" });
  await expect(recent.getByRole("link", { name: /General/ })).toContainText("3.2 km");
  await expect(page.getByRole("link", { name: /^Running 1 run/ })).toBeVisible();
});

test("logs a match from Fitness", async ({ page }) => {
  await page.goto("/fitness");
  await page.getByRole("button", { name: "Log sport" }).click();

  const dialog = page.getByRole("dialog", { name: "Log sport" });
  await dialog.getByRole("button", { name: "Competitive match" }).click();
  await dialog.getByLabel("Final score").fill("21-18");
  await dialog.getByLabel("Opponent").fill("Downtown Squad");
  await dialog.getByRole("button", { name: "Log sport" }).click();

  await expect(dialog).toBeHidden();
  const recent = page.getByRole("region", { name: "Recent activity" });
  await expect(recent.getByRole("link", { name: /Basketball/ })).toContainText(
    "Won 21-18, against Downtown Squad",
  );
  await expect(page.getByRole("link", { name: /^Sports 1 session/ })).toBeVisible();
});

test("starts the next workout, then offers to resume or discard it", async ({ page }) => {
  await seedProgram(uid);
  await page.goto("/fitness");
  const next = page.getByRole("region", { name: "Lower body" });
  await expect(next).toContainText("Back squat, 3 sets of 5");
  await expect(next).toContainText("Romanian deadlift, 3 sets of 8 to 12");
  await expect(next).toContainText("and 1 more");
  await next.getByRole("button", { name: "Start workout" }).click();
  // The first visit compiles the workout page, which can take a while.
  await expect(page).toHaveURL(/\/workout\/\w+/, { timeout: 20_000 });

  await page.goto("/fitness");
  await expect(page.getByText("Unfinished workout")).toBeVisible();
  await expect(page.getByRole("link", { name: "Resume workout" }).first()).toHaveAttribute(
    "href",
    /\/workout\/\w+/,
  );
  await page.getByRole("button", { name: "Discard" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Discard" }).click();
  await expect(page.getByText("Unfinished workout")).toBeHidden();
  await expect(next.getByRole("button", { name: "Start workout" })).toBeVisible();
});

test("moves between weeks and keeps weekly targets", async ({ page }) => {
  await seedProgram(uid);
  await seedActivity(uid);
  await page.goto("/fitness");
  await expect(page.getByRole("region", { name: "Today", exact: true })).toContainText("7 h 10 min");

  await page.getByRole("button", { name: "Set targets" }).click();
  await page.getByRole("dialog").getByLabel("Strength").fill("3");
  await page.getByRole("dialog").getByLabel("Sports").fill("90");
  await page.getByRole("button", { name: "Save targets" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("link", { name: /^Sports \d+ of 90 min/ })).toBeVisible();

  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(page).toHaveURL(/\/fitness\?week=\d{4}-\d{2}-\d{2}/);
  await expect(page.getByRole("region", { name: "This week" })).toBeHidden();
  await page.reload();
  await expect(page.getByRole("region", { name: "This week" })).toBeHidden();
  await page.getByRole("button", { name: "Next week" }).click();
  await expect(page.getByRole("region", { name: "This week" })).toBeVisible();
});

test("edits the next workout, for this time and for the program", async ({ page }) => {
  await seedProgram(uid);
  await page.goto("/workout");
  const exercises = page.getByRole("region", { name: "Exercises" });
  await exercises.getByRole("button", { name: /^Back squat/ }).click();
  const details = page.getByRole("dialog", { name: "Back squat" });
  await expect(details).toContainText("Planned: 3 sets of 5");
  await details.getByRole("button", { name: "Edit" }).click();

  const editor = page.getByRole("dialog", { name: "Edit Lower body" });
  await editor.getByLabel("Sets").first().fill("4");
  await editor.getByLabel("Reps").first().fill("nope");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(editor.getByText("Fix errors before saving.")).toBeVisible();
  await editor.getByLabel("Reps").first().fill("4-6");
  await editor.getByRole("button", { name: "Remove Leg curl" }).click();

  // The picker opens over the editor, and Escape closes only the picker.
  await editor.getByRole("button", { name: "Add exercise" }).click();
  const picker = page.getByRole("dialog", { name: "Add exercise" });
  await expect(picker).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(editor).toBeVisible();
  await editor.getByRole("button", { name: "Add exercise" }).click();
  await picker.getByRole("region", { name: "Common adds" }).getByRole("button").first().click();
  await expect(picker).toBeHidden();

  await editor.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Just this session" }).click();
  await expect(exercises).toContainText("4 sets of 4 to 6");
  await expect(exercises).not.toContainText("Leg curl");
  await expect(page.getByText(/edited for this time/)).toBeVisible();
  await page.reload();
  await expect(exercises).toContainText("Leg curl");

  await exercises.getByRole("button", { name: "Edit", exact: true }).click();
  await editor.getByRole("button", { name: "Remove Leg curl" }).click();
  await editor.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Save to program" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(exercises).toContainText("Back squat");
  await expect(exercises).not.toContainText("Leg curl");
});

test("Strength counts only strength workouts", async ({ page }) => {
  await seedUserDocument(uid, "sessions/run", {
    name: "Long Run",
    activityType: "running",
    status: "completed",
    localDate: daysAgo(0),
    date: new Date(),
    distanceKm: 10,
    sets: [],
  });
  await page.goto("/fitness/weight-lifting");
  await expect(page.getByRole("region", { name: "Appears as you log" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Long Run");
});
