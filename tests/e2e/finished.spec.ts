import { test, expect, type Page } from "@playwright/test";

import {
  clearActiveDay,
  clearEmulators,
  readFirestoreFields,
  seedUserDocument,
  signIn,
} from "./fixtures/auth";
import { seedProgram } from "./fixtures/fitness";
import { seedGoals } from "./fixtures/goals";
import { daysAgo } from "./fixtures/home";
import { seedProjects } from "./fixtures/projects";

/** What is finished in one place is finished everywhere else it shows. */

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

/** The course's milestones that are ticked. */
async function doneMilestones(page: Page) {
  const fields = await readFirestoreFields(page, `users/${uid}/goals/course`);
  const { values } = fields!.milestones.arrayValue as {
    values: { mapValue: { fields: Record<string, Record<string, unknown>> } }[];
  };
  return values.flatMap(({ mapValue: { fields: milestone } }) =>
    milestone.done.booleanValue ? [milestone.id.stringValue] : [],
  );
}

test.describe("a goal's step on Today", () => {
  const STEP = "Finish the course: module 2";

  test("ticks its milestone, and reopens it when unticked", async ({ page }) => {
    await seedGoals(uid);
    await page.goto("/goals");
    await page.getByRole("button", { name: "Add next step to today" }).click();
    await page.getByRole("link", { name: "On today's list" }).click();
    // Goals has a checkbox with the same name.
    await expect(page).toHaveURL(/\/today/);
    await expect(region(page, "Your priorities")).toBeVisible();

    const step = page.getByRole("checkbox", { name: STEP });
    await step.click();
    await expect(step).toBeChecked();
    await expect.poll(() => doneMilestones(page)).toEqual(["m1", "m2"]);
    await step.click();
    await expect(step).not.toBeChecked();
    await expect.poll(() => doneMilestones(page)).toEqual(["m1"]);

    // Ticked on Goals instead, Today says so.
    await page.goto("/goals");
    await region(page, "Next steps").getByRole("checkbox", { name: STEP }).click();
    await expect.poll(() => doneMilestones(page)).toEqual(["m1", "m2"]);
    await page.goto("/today");
    await expect(page.getByText("Milestone finished")).toBeVisible();
  });

  test("also works for one added before the two were linked", async ({ page }) => {
    await seedGoals(uid);
    await seedUserDocument(uid, `daily/${daysAgo(0)}`, {
      localDate: daysAgo(0),
      priorities: [
        { id: "old", title: STEP, goalId: "course" },
        { id: "exam", title: "Take the exam", goalId: "course", milestoneId: "m3" },
        { id: "own", title: "Finish module 1" },
      ],
    });
    await page.goto("/today");
    // Two steps of one goal, one right after the other.
    await page.getByRole("checkbox", { name: STEP }).click();
    await page.getByRole("checkbox", { name: "Take the exam" }).click();
    await expect.poll(() => doneMilestones(page)).toEqual(["m1", "m2", "m3"]);
  });

  test("marked done while ending the day, its milestones are ticked together", async ({ page }) => {
    await seedGoals(uid);
    await seedUserDocument(uid, `daily/${daysAgo(0)}`, {
      localDate: daysAgo(0),
      priorities: [
        { id: "two", title: STEP, goalId: "course", milestoneId: "m2" },
        { id: "exam", title: "Take the exam", goalId: "course", milestoneId: "m3" },
      ],
    });
    await page.goto("/today");
    await page.getByRole("button", { name: "End day" }).click();
    const dialog = page.getByRole("dialog");
    for (const name of [STEP, "Take the exam"]) {
      await dialog.getByRole("group", { name }).getByText("Done", { exact: true }).click();
    }
    await dialog.getByRole("button", { name: /^End/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => doneMilestones(page)).toEqual(["m1", "m2", "m3"]);
  });
});

test.describe("a todo on a project board", () => {
  const TODO = "Write the case study";

  const move = async (page: Page, action: string) => {
    await page.getByRole("button", { name: `More for ${TODO}`, exact: true }).click();
    await page.getByRole("menuitem", { name: action, exact: true }).click();
  };
  const isDone = async (page: Page) =>
    (await readFirestoreFields(page, `users/${uid}/todos/copy`))?.done.booleanValue;

  test.beforeEach(async ({ page }) => {
    await seedProjects(uid);
    await page.goto("/projects");
    await page.getByRole("button", { name: "Open Portfolio site board" }).click();
  });

  test("is ticked when moved to Done, and reopened when moved out", async ({ page }) => {
    await move(page, "Move to Done");
    await expect(region(page, "Done").getByRole("checkbox", { name: TODO })).toBeChecked();
    await expect.poll(() => isDone(page)).toBe(true);
    await move(page, "Move to Backlog");
    await expect(region(page, "Backlog").getByRole("checkbox", { name: TODO })).not.toBeChecked();
    await expect.poll(() => isDone(page)).toBe(false);
  });

  test("is ticked when dragged to Done", async ({ page, isMobile }) => {
    test.skip(isMobile, "Phones show one column at a time");
    const from = (await page.getByRole("button", { name: `Drag ${TODO}` }).boundingBox())!;
    const to = (await region(page, "Done").boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 60, to.y + 60, { steps: 10 });
    await page.mouse.move(to.x + 60, to.y + 90, { steps: 5 });
    await page.mouse.up();
    await expect(region(page, "Done").getByRole("checkbox", { name: TODO })).toBeChecked();
  });

  test("stays where it is until a day is started", async ({ page }) => {
    await clearActiveDay(uid);
    await expect(page.getByRole("link", { name: "Start your day to tick todos" })).toBeVisible();
    await move(page, "Move to Done");
    const message = page.getByText("Start your day on Today first.");
    await expect(message).toBeInViewport();
    await expect(region(page, "Backlog").getByRole("checkbox", { name: TODO })).toBeVisible();
    expect(await isDone(page)).toBe(false);
  });
});

test.describe("today's workout", () => {
  const finish = (fields: Record<string, string>) =>
    seedUserDocument(uid, "sessions/today", {
      localDate: daysAgo(0),
      date: new Date(),
      startedAt: new Date(),
      status: "completed",
      source: "compass",
      activityType: "weight_lifting",
      name: "Arms",
      sets: [],
      ...fields,
    });

  test("says it is done on Today, Calendar and Home", async ({ page }) => {
    await seedProgram(uid);
    await finish({ status: "in_progress" });
    await page.goto("/today");
    const schedule = region(page, "Schedule");
    await expect(schedule.getByRole("link", { name: "Start workout" })).toBeVisible();

    // Another workout than the one planned for this weekday counts too.
    await finish({});
    await expect(schedule.getByRole("link", { name: "Arms, done. Open it" })).toHaveAttribute(
      "href",
      "/workout/today",
    );
    await expect(schedule.getByRole("link", { name: "Start workout" })).toHaveCount(0);

    await page.goto("/calendar");
    await page.getByRole("tab", { name: "Day" }).click();
    const row = page.getByRole("listitem").filter({ hasText: "Arms" });
    await expect(row).toContainText("Done");
    await expect(row).not.toContainText("Any time");
    await expect(row.getByRole("link")).toHaveAttribute("href", "/workout/today");
    await page.getByRole("button", { name: "Next day" }).click();
    await expect(page.getByText("Any time")).toBeVisible();

    await page.goto("/");
    await expect(region(page, "This week")).toContainText("Arms, done");
  });

  test("is still to do after a run", async ({ page }) => {
    await seedProgram(uid);
    await finish({ activityType: "running", name: "Morning run" });
    await page.goto("/today");
    await expect(
      region(page, "Schedule").getByRole("link", { name: "Start workout" }),
    ).toBeVisible();
  });
});
