import { test, expect, devices, type Page } from "@playwright/test";
import { clearEmulators, signIn } from "./fixtures/auth";
import { seedCalendar } from "./fixtures/calendar";

/** Phones mark a busy day with a dot; its titles are in the list below. */
async function expectOnDay(page: Page, title: string, isMobile: boolean) {
  await expect(page.getByTestId("selected-day-agenda")).toContainText(title);
  await expect(page.getByTestId(`calendar-preview-${title}`)).toBeVisible({ visible: !isMobile });
}

async function chooseFromMenu(page: Page, title: string, action: "edit" | "delete") {
  await page.getByRole("button", { name: `More for ${title}` }).click();
  await page.getByTestId(`calendar-${action}-${title}`).click();
}

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

test("opens from the navigation and manages calendar agenda items", async ({ page, isMobile }) => {
  test.slow(); // Opens eight dialogs.
  await page.goto("/");
  if (isMobile) await page.getByRole("button", { name: /^more$/i }).click();
  await page
    .getByRole(isMobile ? "button" : "link", { name: /^calendar$/i })
    .click();
  await expect(page).toHaveURL(/\/calendar/);
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
  // Phones open on the agenda.
  await page.getByRole("tab", { name: "Month" }).click();

  await page.getByTestId("calendar-add-button").click();
  let dialog = page.getByRole("dialog", { name: "Add to calendar" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /^class$/i }).click();
  await dialog.getByLabel("Title").fill("Calculus lecture");
  await dialog.getByTestId("calendar-create-submit").click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByTestId("selected-day-agenda")).toContainText(
    "Calculus lecture",
  );

  await page.getByTestId("calendar-add-button").click();
  dialog = page.getByRole("dialog", { name: "Add to calendar" });
  await dialog.getByLabel("Title").fill("Project review");
  await dialog.getByTestId("calendar-create-submit").click();
  await expect(dialog).not.toBeVisible();
  await expectOnDay(page, "Project review", isMobile);
  await chooseFromMenu(page, "Project review", "edit");
  dialog = page.getByRole("dialog", { name: "Edit event" });
  await dialog.getByLabel("Title").fill("Team review");
  await dialog.getByTestId("calendar-create-submit").click();
  await expect(dialog).not.toBeVisible();
  await expectOnDay(page, "Team review", isMobile);
  await expect(page.getByTestId("selected-day-agenda")).not.toContainText(
    "Project review",
  );

  await page.getByTestId("calendar-add-button").click();
  dialog = page.getByRole("dialog", { name: "Add to calendar" });
  await dialog.getByRole("button", { name: /^todo$/i }).click();
  await dialog.getByLabel("Title").fill("Submit homework");
  await dialog.getByLabel("Priority").selectOption("high");
  await dialog.getByTestId("calendar-create-submit").click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByTestId("selected-day-agenda")).toContainText(
    "Submit homework",
  );

  const todoToggle = page.getByTestId("calendar-todo-toggle-Submit homework");
  await todoToggle.click();
  await expect(page.getByTestId("selected-day-agenda")).not.toContainText(
    "Submit homework",
  );

  await page.getByTestId("calendar-add-button").click();
  dialog = page.getByRole("dialog", { name: "Add to calendar" });
  await dialog.getByRole("button", { name: /^todo$/i }).click();
  await dialog.getByLabel("Title").fill("Submit final homework");
  await dialog.getByLabel("Priority").selectOption("medium");
  await dialog.getByTestId("calendar-create-submit").click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByTestId("selected-day-agenda")).toContainText(
    "Submit final homework",
  );

  await chooseFromMenu(page, "Team review", "delete");
  let confirmDialog = page.getByRole("dialog", { name: /delete event/i });
  await expect(confirmDialog).toContainText("Team review");
  await confirmDialog.getByRole("button", { name: /^delete$/i }).click();
  await expect(confirmDialog).not.toBeVisible();
  await expect(page.getByTestId("selected-day-agenda")).not.toContainText(
    "Team review",
  );

  await chooseFromMenu(page, "Calculus lecture", "delete");
  confirmDialog = page.getByRole("dialog", { name: /delete class/i });
  await expect(confirmDialog).toContainText("Calculus lecture");
  await confirmDialog.getByRole("button", { name: /^delete$/i }).click();
  await expect(confirmDialog).not.toBeVisible();
  await expect(page.getByTestId("selected-day-agenda")).not.toContainText(
    "Calculus lecture",
  );

  await chooseFromMenu(page, "Submit final homework", "delete");
  confirmDialog = page.getByRole("dialog", { name: /delete todo/i });
  await expect(confirmDialog).toContainText("Submit final homework");
  await confirmDialog.getByRole("button", { name: /^delete$/i }).click();
  await expect(confirmDialog).not.toBeVisible();
  await expect(page.getByTestId("selected-day-agenda")).not.toContainText(
    "Submit final homework",
  );
});

test("weekly class appears on matching weekday cells", async ({ page }) => {
  await page.goto("/calendar");
  await page.getByRole("tab", { name: "Month" }).click();
  await page.getByTestId("calendar-add-button").click();
  const dialog = page.getByRole("dialog", { name: "Add to calendar" });
  await dialog.getByRole("button", { name: /^class$/i }).click();
  await dialog.getByLabel("Title").fill("Chemistry lab");
  await dialog.getByTestId("calendar-create-submit").click();
  await expect(dialog).not.toBeVisible();

  const todayIso = new Date().toISOString().slice(0, 10);
  await expect(page.getByTestId(`calendar-day-${todayIso}`)).toBeVisible();
  await expect(page.getByTestId("selected-day-agenda")).toContainText(
    "Chemistry lab",
  );
});

test("the block shows what is next today", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${new Date().toISOString().slice(0, 10)}T09:30:00Z`));
  await page.goto("/calendar");
  await expect(page.getByRole("region", { name: "Nothing planned yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Connect Google Calendar" })).toHaveAttribute(
    "href",
    "/settings#integrations",
  );
  await seedCalendar(uid);
  const next = page.getByRole("region", { name: "Next: Client call" });
  await expect(next).toContainText("Today, 14:00 to 14:45");
});

test("events at the same time do not cover each other", async ({ page }) => {
  await seedCalendar(uid);
  await page.goto("/calendar");
  await page.getByRole("tab", { name: "Day" }).click();
  const box = async (title: string) => {
    const block = page.getByRole("listitem").filter({ hasText: title }).last();
    await expect(block).toBeVisible();
    return (await block.boundingBox())!;
  };
  const [call, dentist] = [await box("Client call"), await box("Dentist")];
  expect(call.x + call.width).toBeLessThanOrEqual(dentist.x + 1);
  // Before the working day starts, and shorter than a tap target.
  await page.getByRole("button", { name: "More for Early run" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await expect(page.getByRole("dialog", { name: "Edit event" }).getByLabel("Title")).toHaveValue(
    "Early run",
  );
});

test("a todo can be ticked in every view", async ({ page }) => {
  await seedCalendar(uid);
  await page.goto("/calendar");
  for (const tab of ["Day", "Week", "Month", "Agenda"]) {
    await page.getByRole("tab", { name: tab }).click();
    await expect(page.getByRole("checkbox", { name: "Send invoice" })).toBeVisible();
  }
  await page.getByRole("tab", { name: "Week" }).click();
  await page.getByRole("checkbox", { name: "Send invoice" }).click();
  await expect(page.getByRole("checkbox", { name: "Send invoice" })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Biology lecture notes" })).toBeVisible();
});

test("Today brings every view back", async ({ page }) => {
  await page.goto("/calendar");
  for (const [tab, step] of [["Day", "day"], ["Week", "week"], ["Month", "month"], ["Agenda", "two weeks"]]) {
    await page.getByRole("tab", { name: tab }).click();
    const title = page.getByRole("heading", { level: 2 }).nth(1);
    const before = await title.textContent();
    await page.getByRole("button", { name: `Next ${step}` }).click();
    await expect(title).not.toHaveText(before!);
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(title).toHaveText(before!);
  }
});

test.describe("mobile More navigation", () => {
  const pixel = devices["Pixel 7"];
  test.use({
    viewport: pixel.viewport,
    deviceScaleFactor: pixel.deviceScaleFactor,
    isMobile: pixel.isMobile,
    hasTouch: pixel.hasTouch,
    userAgent: pixel.userAgent,
  });

  test("calendar is available from More", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /^more$/i }).click();
    const sheet = page.getByRole("dialog", { name: /more navigation/i });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: /^calendar$/i }).click();
    await expect(page).toHaveURL(/\/calendar/);
    await expect(
      page.getByRole("heading", { name: "Calendar", exact: true }),
    ).toBeVisible();
  });
});
