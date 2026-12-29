import { test, expect } from "@playwright/test";
import {
  clearActiveDay,
  clearEmulators,
  completeOnboarding,
  readFirestoreFields,
  seedUserDocument,
  signIn,
} from "./fixtures/auth";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
  await completeOnboarding(page);
  await page.goto("/todos");
});

test("add a todo and see it in the list", async ({ page }) => {
  await page.getByPlaceholder("Add a todo").fill("Buy milk");
  await page.getByRole("button", { name: /^add$/i }).click();
  await expect(page.getByText("Buy milk")).toBeVisible();
});

test("toggle a todo to done", async ({ page }) => {
  await page.getByPlaceholder("Add a todo").fill("Read for 20 min");
  await page.getByRole("button", { name: /^add$/i }).click();
  await expect(page.getByText("Read for 20 min")).toBeVisible();

  // Tap the row to toggle done.
  await page.getByText("Read for 20 min").click();

  // Completed todos sink into a divider labeled "Done" with a count.
  // Waiting for that divider proves the toggle wrote.
  await expect(page.getByText(/^done$/i)).toBeVisible({ timeout: 5_000 });
});

test("Routines tab opens via the tab control", async ({ page }) => {
  await page.getByRole("tab", { name: /routines/i }).click();
  await expect(page).toHaveURL(/tab=routines/);
  await expect(page.getByPlaceholder(/new routine/i)).toBeVisible();
});

test("add a routine with custom schedule", async ({ page }) => {
  await page.getByRole("tab", { name: /routines/i }).click();
  await page.getByPlaceholder(/new routine/i).fill("Drink water");
  // Default selection is "Daily" — leave it.
  await page.getByRole("button", { name: /^add$/i }).click();
  await expect(page.getByText("Drink water")).toBeVisible();
});

test("without a day in progress, todos stay usable and point to Today", async ({ page }) => {
  await clearActiveDay(uid);

  const notice = page.getByRole("region", { name: "No day in progress" });
  await expect(notice).toBeVisible();
  await page.getByPlaceholder("Add a todo").fill("Buy milk");
  await page.getByRole("button", { name: /^add$/i }).click();
  await expect(page.getByText("Buy milk")).toBeVisible();

  await notice.getByRole("link", { name: "Go to Today" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("button", { name: "Start my day" })).toBeVisible();
});

test("without a day in progress, saved spending and earlier days stay open", async ({ page }) => {
  await clearActiveDay(uid);
  const notice = page.getByRole("region", { name: "No day in progress" });
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

  await page.goto("/money");
  await expect(notice).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent Transactions" })).toBeVisible();

  await page.goto("/nutrition");
  await expect(notice).toBeVisible();
  await page.goto(`/nutrition?date=${yesterday}`);
  await expect(page.getByRole("button", { name: /log food/i }).first()).toBeVisible();
  await expect(notice).toBeHidden();

  await page.goto("/check-in");
  await expect(notice).toBeVisible();
  await page.goto(`/check-in?date=${yesterday}`);
  await expect(page.getByRole("textbox").first()).toBeVisible();
  await expect(notice).toBeHidden();
});

const DAY_MS = 86_400_000;
/** The seeded profile uses UTC, so UTC dates are the app's local dates. */
const dateFromToday = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

test("a todo is edited and deleted from its menu", async ({ page }) => {
  await seedUserDocument(uid, "todos/rent", {
    title: "Pay rent",
    done: false,
    dueDate: dateFromToday(-3),
    recurrence: "weekly",
  });
  const overdue = page.getByRole("region", { name: "Overdue" });
  await expect(overdue).toContainText("3 days late");
  await expect(overdue).toContainText("Repeats weekly");

  await page.getByRole("button", { name: "More for Pay rent" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit todo" });
  await dialog.getByLabel("Todo", { exact: true }).fill("Pay rent and power");
  await dialog.getByRole("button", { name: "Clear date" }).click();
  await dialog.getByLabel("Repeat").selectOption("none");
  await dialog.getByRole("button", { name: "Save todo" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("region", { name: "No date" })).toContainText(
    "Pay rent and power",
  );
  const saved = await readFirestoreFields(page, `users/${uid}/todos/rent`);
  expect(saved?.dueDate).toBeUndefined();
  expect(saved?.recurrence).toBeUndefined();

  await page.getByRole("button", { name: "More for Pay rent and power" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page
    .getByRole("dialog", { name: /^Delete/ })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.getByRole("checkbox", { name: "Pay rent and power" })).toBeHidden();
  await expect
    .poll(() => readFirestoreFields(page, `users/${uid}/todos/rent`))
    .toBeNull();
});

test("a todo added offline shows at once and the form stays usable", async ({
  page,
  context,
}) => {
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeVisible();
  await context.setOffline(true);
  const field = page.getByPlaceholder("Add a todo");
  await field.fill("Buy milk");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Buy milk" })).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeVisible();
  await context.setOffline(false);
});

test("a routine is ticked, corrected, edited, and deleted", async ({ page }) => {
  await seedUserDocument(uid, "routines/water", {
    name: "Drink water",
    weekdays: EVERY_DAY,
    active: true,
    done: { [dateFromToday(-2)]: true },
    timeBlock: "morning",
  });
  const readDone = async () => {
    const fields = await readFirestoreFields(page, `users/${uid}/routines/water`);
    const done = fields?.done?.mapValue as { fields?: object } | undefined;
    return Object.keys(done?.fields ?? {}).sort();
  };
  await page.goto("/todos?tab=routines");
  const morning = page.getByRole("region", { name: "Morning" });

  await morning.getByRole("checkbox", { name: "Drink water" }).click();
  await expect.poll(readDone).toEqual([dateFromToday(-2), dateFromToday(0)]);

  // The day missed in between.
  await morning.getByRole("button", { name: /change an earlier day/i }).click();
  const days = page.getByRole("dialog", { name: "Drink water" });
  await expect(days.getByRole("checkbox")).toHaveCount(3);
  await days.getByRole("checkbox").first().click();
  await expect
    .poll(readDone)
    .toEqual([dateFromToday(-2), dateFromToday(-1), dateFromToday(0)]);
  await days.getByRole("button", { name: "Close" }).click();
  await expect(morning).toContainText("Streak 3, best 3");

  await page.getByRole("button", { name: "More for Drink water" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const editor = page.getByRole("dialog", { name: "Edit routine" });
  await editor.getByLabel("Routine", { exact: true }).fill("Drink two glasses");
  await editor.getByRole("button", { name: "Weekdays" }).click();
  await editor.getByRole("button", { name: "Evening" }).click();
  await editor.getByRole("button", { name: "Save routine" }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByRole("region", { name: "Evening" })).toContainText(
    "Drink two glasses",
  );

  await page.getByRole("button", { name: "More for Drink two glasses" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page
    .getByRole("dialog", { name: /^Delete/ })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.getByRole("checkbox", { name: "Drink two glasses" })).toBeHidden();
});

test("routines work the same inside Manage routines on Today", async ({ page }) => {
  await seedUserDocument(uid, "routines/water", {
    name: "Drink water",
    weekdays: EVERY_DAY,
    active: true,
    done: {},
    timeBlock: "morning",
  });
  await page.goto("/today");
  await page.getByRole("button", { name: "Manage routines" }).click();
  const manage = page.getByRole("dialog", { name: "Manage routines" });

  await manage.getByRole("button", { name: "More for Drink water" }).click();
  await page.getByRole("menuitem", { name: "Pause" }).click();
  await expect(manage).toContainText("Paused");

  await manage.getByRole("button", { name: "Edit times of day" }).click();
  const times = page.getByRole("dialog", { name: "Times of day" });
  await times.getByRole("button", { name: "More for Morning" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await times.getByLabel("Name").fill("Sunrise");
  await times.getByRole("button", { name: "Done" }).click();
  await times.getByRole("button", { name: "Save changes" }).click();
  await expect(times).toBeHidden();
  await expect(manage.getByRole("region", { name: "Sunrise" })).toContainText("Drink water");

  await manage.getByRole("button", { name: "More for Drink water" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  // Escape closes the question, not the dialog behind it.
  await expect(page.getByRole("dialog", { name: /^Delete/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: /^Delete/ })).toBeHidden();
  await expect(manage).toBeVisible();
});
