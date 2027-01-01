import { test, expect, type Page } from "@playwright/test";

import { longDate } from "../../src/lib/today/dates";
import { clearEmulators, seedUserDocument, signIn } from "./fixtures/auth";
import { seedProgram } from "./fixtures/fitness";
import { daysAgo } from "./fixtures/home";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
  // Mid-morning, so the same events are ahead whenever this runs.
  await page.clock.setFixedTime(new Date(`${daysAgo(0)}T09:30:00Z`));
});

const seedEvent = (id: string, fields: Record<string, unknown>) =>
  seedUserDocument(uid, `calendarItems/${id}`, {
    type: "event",
    recurrence: "none",
    active: true,
    ...fields,
  } as never);

const block = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

test("the block looks ahead when nothing is left today", async ({ page }) => {
  const inThreeDays = daysAgo(-3);
  await seedEvent("done", { title: "Breakfast call", date: daysAgo(0), startTime: "08:00", endTime: "08:30" });
  await seedEvent("far", { title: "Conference", date: daysAgo(-40) });
  await page.goto("/calendar");
  await expect(block(page, "Next: Conference")).toContainText(`${longDate(daysAgo(-40))}, all day`);

  // A weekly event counts from its next day, not from today.
  await seedEvent("shift", {
    title: "Work shift",
    recurrence: "weekly",
    weekdays: [weekday(inThreeDays)],
    startTime: "10:00",
    endTime: "18:00",
  });
  await expect(block(page, "Next: Work shift")).toContainText(
    `${longDate(inThreeDays).split(",")[0]}, 10:00 to 18:00`,
  );

  await seedUserDocument(uid, "todos/rent", { title: "Pay rent", dueDate: daysAgo(0), done: false } as never);
  await seedEvent("dentist", { title: "Dentist", date: daysAgo(-1), startTime: "15:00" });
  const next = block(page, "Next: Dentist");
  await expect(next).toContainText("Tomorrow, 15:00");
  await expect(next).toContainText("1 todo due today");

  // Anything left today comes first.
  await seedEvent("call", { title: "Client call", date: daysAgo(0), startTime: "14:00" });
  await expect(block(page, "Next: Client call")).toContainText("Today, 14:00");
});

test("a class waits for its term, and a finished one is not next", async ({ page }) => {
  const everyDay = [0, 1, 2, 3, 4, 5, 6];
  const lesson = { type: "class", weekdays: everyDay, startTime: "09:00", endTime: "10:00", active: true };
  await seedUserDocument(uid, "calendarItems/old", {
    ...lesson,
    title: "Old class",
    startDate: daysAgo(60),
    endDate: daysAgo(5),
  } as never);
  await seedUserDocument(uid, "calendarItems/new", {
    ...lesson,
    title: "New class",
    startDate: daysAgo(-20),
  } as never);
  await page.goto("/calendar");
  await expect(block(page, "Next: New class")).toContainText(
    `${longDate(daysAgo(-20))}, 09:00 to 10:00`,
  );
});

test("an empty calendar offers ways to start", async ({ page }) => {
  await page.goto("/calendar");
  await page.getByRole("tab", { name: "Month" }).click();
  const quickAdd = block(page, "Quick add");
  const dialog = page.getByRole("dialog", { name: "Add to calendar" });

  await quickAdd.getByRole("button", { name: "Add a weekly class" }).click();
  await expect(dialog.getByRole("button", { name: "Class", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await quickAdd.getByRole("button", { name: "Add a due todo" }).click();
  await expect(dialog.getByLabel("Due date")).toHaveValue(daysAgo(0));
  await page.keyboard.press("Escape");
  // The main button still starts blank.
  await page.getByTestId("calendar-add-button").click();
  await expect(dialog.getByLabel("Title")).toHaveValue("");
  await expect(dialog.getByRole("button", { name: "One time" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");

  await quickAdd.getByRole("button", { name: "Add a work shift" }).click();
  await expect(dialog.getByRole("button", { name: "Every week" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByLabel("Title")).toHaveValue("Work shift");
  await dialog.getByTestId("calendar-create-submit").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("selected-day-agenda")).toContainText("09:00 to 17:00");
  await expect(quickAdd).toHaveCount(0);
});

test("planned workouts show from today on, and lead to the program", async ({ page, isMobile }) => {
  await seedProgram(uid);
  const names = ["Lower body", "Upper body"];
  const planned = names[weekday(daysAgo(0)) % 2];
  const tomorrow = names[weekday(daysAgo(-1)) % 2];
  await page.goto("/calendar");
  await expect(block(page, "No events yet")).toBeVisible();

  await page.getByRole("tab", { name: "Day" }).click();
  const row = page.getByRole("listitem").filter({ hasText: planned });
  await expect(row).toContainText("Any time");
  await expect(row).toContainText("Workout");
  await expect(row.getByRole("link", { name: `Open ${planned}` })).toHaveAttribute("href", "/workout");
  // It is changed in the program, not here.
  await expect(page.getByRole("button", { name: `More for ${planned}` })).toHaveCount(0);

  await page.getByRole("button", { name: "Next day" }).click();
  await expect(page.getByRole("link", { name: `Open ${tomorrow}` })).toHaveAttribute(
    "href",
    "/workout/program",
  );
  await page.getByRole("button", { name: "Previous day" }).click();
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(page.getByText("Nothing scheduled.")).toBeVisible();

  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page.getByRole("tab", { name: "Month" }).click();
  await expect(page.getByTestId(`calendar-day-${daysAgo(0)}`)).toHaveAccessibleName(/1 item$/);
  await page.getByRole("tab", { name: "Week" }).click();
  await expect(page.getByRole("link", { name: `Open ${planned}` }).filter({ visible: true }).first()).toBeVisible();
  if (isMobile) return;
  await page.getByRole("link", { name: `Open ${planned}` }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/workout/);
});
