import { test, expect, type Page } from "@playwright/test";

import {
  clearActiveDay,
  clearEmulators,
  readFirestoreFields,
  seedUserDocument,
  signIn,
} from "./fixtures/auth";
import { seedGoals } from "./fixtures/goals";
import { daysAgo } from "./fixtures/home";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

const card = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

async function openCourse(page: Page) {
  await card(page, "Personal").getByRole("button", { name: /Finish the course/ }).click();
  return page.getByRole("dialog", { name: "Finish the course" });
}

test("milestones are added with a date, changed and removed", async ({ page }) => {
  await seedGoals(uid);
  await page.goto("/goals");
  const ahead = card(page, "Milestones ahead");
  await expect(ahead.getByRole("button")).toHaveCount(1);

  const dialog = await openCourse(page);
  const order = () =>
    dialog
      .getByRole("checkbox")
      .evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label")));
  await dialog.getByRole("button", { name: "Add milestone" }).click();
  await dialog.getByLabel("Milestone", { exact: true }).fill("Book the exam");
  await dialog.getByLabel("Date, optional").fill(daysAgo(-1));
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  // Due before module 2, so it is the next step.
  await expect
    .poll(order)
    .toEqual(["Finish module 1", "Book the exam", "Finish the course: module 2", "Take the exam"]);

  await dialog.getByRole("button", { name: "Edit Take the exam" }).click();
  await dialog.getByLabel("Date, optional").fill(daysAgo(2));
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("2 days late")).toBeVisible();

  await dialog.getByRole("button", { name: "Edit Finish the course: module 2" }).click();
  await dialog.getByLabel("Milestone", { exact: true }).fill("Finish module 2");
  await dialog.getByLabel("Date, optional").fill("");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("button", { name: "Edit Finish module 2" })).toBeVisible();
  await page.keyboard.press("Escape");

  const rows = ahead.getByRole("button");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Take the exam");
  await expect(rows.nth(0)).toContainText("2 days late");
  await expect(rows.nth(1)).toContainText("Tomorrow");
  await expect(card(page, "Finish the course")).toContainText("Next step: Take the exam");

  await rows.nth(0).click();
  await dialog.getByRole("button", { name: "Edit Take the exam" }).click();
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect.poll(order).toEqual(["Finish module 1", "Book the exam", "Finish module 2"]);
  await page.reload();
  await expect(ahead.getByRole("button")).toHaveCount(1);
});

test("the next step is added to Today once, beside what is there", async ({ page }) => {
  await seedGoals(uid);
  await seedUserDocument(uid, `daily/${daysAgo(0)}`, {
    localDate: daysAgo(0),
    bodyweightKg: 72.4,
    priorities: [{ id: "a", title: "Call the bank" }],
  });
  await page.goto("/goals");
  await page.getByRole("button", { name: "Add next step to today" }).click();
  await expect(page.getByRole("button", { name: "Add next step to today" })).toHaveCount(0);
  await page.getByRole("link", { name: "On today's list" }).click();
  await expect(page).toHaveURL(/\/today/);
  await expect(page.getByText("Call the bank").first()).toBeVisible();
  await expect(page.getByText("Finish the course: module 2").first()).toBeVisible();
  const saved = JSON.stringify(
    await readFirestoreFields(page, `users/${uid}/daily/${daysAgo(0)}`),
  );
  expect(saved).toContain("Call the bank");
  expect(saved).toContain('"goalId"');
  expect(saved).toContain("72.4");
});

test("a full day is not added to, and only Today starts a day", async ({ page }) => {
  await seedGoals(uid);
  await seedUserDocument(uid, `daily/${daysAgo(0)}`, {
    localDate: daysAgo(0),
    priorities: ["One", "Two", "Three"].map((title) => ({ id: title, title })),
  });
  await page.goto("/goals");
  await expect(page.getByRole("link", { name: "Today is full" })).toBeVisible();
  await clearActiveDay(uid);
  await expect(page.getByRole("link", { name: "Today is full" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add next step to today" })).toHaveCount(0);
});

test("an empty page offers goals to adjust", async ({ page }) => {
  await page.goto("/goals");
  await page.getByRole("button", { name: "Use Train three times a week" }).click();
  const dialog = page.getByRole("dialog", { name: "New goal" });
  await expect(dialog.getByText("Step 2 of 5: Goal")).toBeVisible();
  await expect(dialog.getByLabel("Goal", { exact: true })).toHaveValue("Train three times a week");
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByLabel("What to measure")).toHaveValue("workouts_per_week");
  await dialog.getByLabel("Target, optional").fill("4");
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByLabel("First milestone").fill("Pick the days");
  await dialog.getByLabel("Milestone date, optional").fill(daysAgo(-3));
  // A double tap on the last Next must not create the goal, so it waits a moment.
  await page.waitForTimeout(400);
  await dialog.getByRole("button", { name: "Create goal" }).click();
  await expect(card(page, "Fitness")).toContainText("0 of 4 workouts this week");
  await expect(card(page, "Milestones ahead")).toContainText("Pick the days");
});

test("the form has ideas for its area until a goal is typed", async ({ page }) => {
  await seedGoals(uid);
  await page.goto("/goals");
  await page.getByRole("button", { name: "Add routines goal" }).click();
  const dialog = page.getByRole("dialog", { name: "New goal" });
  await dialog.getByLabel("Goal", { exact: true }).fill("Stretch");
  await expect(dialog.getByRole("group", { name: "Or pick one" })).toHaveCount(0);
  await dialog.getByLabel("Goal", { exact: true }).fill("");
  await dialog.getByRole("button", { name: "Sleep seven hours" }).click();
  await expect(dialog.getByLabel("Goal", { exact: true })).toHaveValue("Sleep seven hours");
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByLabel("What to measure")).toHaveValue("sleep_avg");
  await expect(dialog.getByLabel("Target, optional")).toHaveValue("7");
});
