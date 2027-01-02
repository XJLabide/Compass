import { test, expect, type Page } from "@playwright/test";
import {
  clearActiveDay,
  clearEmulators,
  readFirestoreFields,
  seedUserDocument,
  signIn,
} from "./fixtures/auth";
import { daysAgo } from "./fixtures/home";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

const region = (page: Page, name: string) => page.getByRole("region", { name });

test.describe("setup on Home", () => {
  test("the checklist follows what is set up, and the day still starts on Today", async ({
    page,
  }) => {
    await clearActiveDay(uid);
    await seedUserDocument(uid, "budgets/monthly", {
      name: "Monthly",
      mode: "monthly",
      amountMinor: 100_000,
      currency: "USD",
      startDate: daysAgo(0),
      endDate: daysAgo(-30),
      active: true,
    });
    await page.goto("/");

    const setup = region(page, "Set up your Compass");
    const steps = region(page, "Steps");
    // The test profile has a protein target, and there is a budget.
    await expect(setup).toContainText("2 of 6 done");
    await expect(steps.getByRole("link", { name: "Set a budget" })).toHaveCount(0);
    await expect(steps.getByRole("link", { name: "Pick a training program" })).toHaveAttribute(
      "href",
      "/fitness",
    );
    await expect(region(page, "Appears as you log")).toContainText("0 of 7 daily logs");
    for (const name of ["This week", "Trends", "Activity", "Volume by muscle", "Recent PRs"]) {
      await expect(region(page, name)).toHaveCount(0);
    }

    await setup.getByLabel("First, what matters most today?").fill("Call the bank");
    await setup.getByRole("button", { name: "Save" }).click();
    await expect(setup).toContainText("3 of 6 done");
    const profile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
    expect(profile?.activeDayDate).toBeUndefined();

    await setup.getByRole("link", { name: "Start your day" }).click();
    await expect(page.getByRole("list", { name: "Chosen priorities" })).toContainText(
      "Call the bank",
    );
  });

  test("hiding it is remembered", async ({ page }) => {
    await page.goto("/");
    await region(page, "Set up your Compass").getByRole("button", { name: "Hide setup" }).click();
    await expect(page.getByRole("heading", { name: "Log your first day" })).toBeVisible();
    await expect(region(page, "Steps")).toHaveCount(0);
    await expect
      .poll(async () => (await readFirestoreFields(page, `users/${uid}/profile/profile`))?.setupHidden)
      .toEqual({ booleanValue: true });
    await page.reload();
    await expect(page.getByRole("heading", { name: "Log your first day" })).toBeVisible();
    await expect(region(page, "Set up your Compass")).toHaveCount(0);
  });

  test("it gives way to the streak after a week of logs", async ({ page }) => {
    for (const days of [0, 1, 2, 3, 4, 5]) {
      await seedUserDocument(uid, `daily/${daysAgo(days)}`, { localDate: daysAgo(days), mood: 4 });
    }
    await page.goto("/");
    await expect(region(page, "Set up your Compass")).toBeVisible();
    await expect(region(page, "This week")).toBeVisible();
    await expect(region(page, "Appears as you log")).toContainText("6 of 7 daily logs");

    await seedUserDocument(uid, `daily/${daysAgo(6)}`, { localDate: daysAgo(6), mood: 4 });
    await expect(region(page, "Current streak")).toContainText("7days");
    await expect(region(page, "Set up your Compass")).toHaveCount(0);
  });

  test("todos, routines and projects start with one tap", async ({ page }) => {
    await page.goto("/");
    const todos = region(page, "Todos");
    await todos.getByRole("button", { name: "Add Pay a bill" }).click();
    await expect(todos.getByRole("checkbox", { name: "Pay a bill" })).toBeVisible();
    await expect(todos.getByRole("button", { name: "Add Pay a bill" })).toHaveCount(0);
    // The rest stay, so several can be added in a row.
    await todos.getByLabel("New todo").fill("Water the plants");
    await todos.getByRole("button", { name: "Add todo" }).click();
    await expect(todos.getByRole("checkbox", { name: "Water the plants" })).toBeVisible();

    const routines = region(page, "Routines");
    await routines.getByRole("button", { name: "Add Drink water" }).click();
    await expect(routines).toContainText("0 of 1 done today");
    await expect(region(page, "Steps").getByRole("link", { name: /first routine/ })).toHaveCount(0);

    await page.getByRole("link", { name: "Start a Video project" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Name")).toHaveValue("Video");
    await expect(page).toHaveURL(/\/projects$/);
  });
});

test("a first morning offers examples, and what is added is there once the day starts", async ({
  page,
}) => {
  await clearActiveDay(uid);
  await page.goto("/today");
  await page.getByRole("button", { name: "Add Plan the week" }).click();
  await expect(page.getByRole("list", { name: "Chosen priorities" })).toContainText(
    "Plan the week",
  );
  await expect(region(page, "How a day works")).toBeVisible();

  const todos = region(page, "Todos for today");
  await todos.getByRole("button", { name: "Add Reply to messages" }).click();
  await expect(todos).toContainText("1 added. Check it off once your day starts.");
  const routines = region(page, "Routines");
  await routines.getByRole("button", { name: "Add Stretch" }).click();
  await routines.getByRole("button", { name: "Add Make bed" }).click();
  await expect(routines).toContainText("2 added. Check them off once your day starts.");

  await page.getByRole("button", { name: "Start my day" }).click();
  await expect(
    region(page, "Due today").getByRole("checkbox", { name: "Reply to messages" }),
  ).toBeVisible();
  await expect(routines.getByRole("checkbox", { name: "Stretch" })).toBeVisible();
  await expect(region(page, "How a day works")).toHaveCount(0);

  // Examples are for a first visit only.
  await page.reload();
  await expect(routines.getByRole("checkbox", { name: "Stretch" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Drink water" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add Pay a bill" })).toHaveCount(0);
});

test("an empty schedule opens the event form", async ({ page }) => {
  await page.goto("/today");
  await region(page, "Schedule").getByRole("link", { name: "Add event" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page).toHaveURL(/\/calendar$/);
});

test("the budget step opens the Budget tab", async ({ page }) => {
  await page.goto("/");
  await region(page, "Steps").getByRole("link", { name: "Set a budget" }).click();
  await expect(page.getByRole("tab", { name: "Budget" })).toHaveAttribute("aria-selected", "true");
});

test("an empty todo list offers todos and routines", async ({ page }) => {
  await page.goto("/todos");
  const ideas = region(page, "Things people forget");
  await ideas.getByRole("button", { name: "Add Back up your phone" }).click();
  await expect(region(page, "No date")).toContainText("Repeats weekly");
  await expect(ideas.getByRole("button", { name: "Add Back up your phone" })).toHaveCount(0);
  await ideas.getByRole("button", { name: "Add Renew an ID" }).click();
  await expect(region(page, "No date").getByRole("checkbox")).toHaveCount(2);

  await region(page, "Make it a routine").getByRole("button", { name: "Add Read ten pages" }).click();
  await page.getByRole("tab", { name: "Routines" }).click();
  await expect(region(page, "Before Bed")).toContainText("Read ten pages");

  await page.goto("/todos");
  await expect(region(page, "No date")).toBeVisible();
  await expect(ideas).toHaveCount(0);
  await expect(region(page, "Make it a routine")).toHaveCount(0);
});
