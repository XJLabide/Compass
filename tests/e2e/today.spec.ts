import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, readFirestoreFields, signIn } from "./fixtures/auth";

const DOCUMENTS_URL =
  "http://127.0.0.1:8281/v1/projects/demo-compass-e2e/databases/p-tracker/documents";
const OWNER_HEADERS = {
  "Content-Type": "application/json",
  Authorization: "Bearer owner",
};
const DAY_MS = 86_400_000;

type FirestoreValue = Record<string, unknown>;
type Seed = string | number | boolean | Date | Seed[] | { [field: string]: Seed };

function toValue(seed: Seed): FirestoreValue {
  if (typeof seed === "string") return { stringValue: seed };
  if (typeof seed === "boolean") return { booleanValue: seed };
  if (typeof seed === "number") {
    return Number.isInteger(seed) ? { integerValue: String(seed) } : { doubleValue: seed };
  }
  if (seed instanceof Date) return { timestampValue: seed.toISOString() };
  if (Array.isArray(seed)) return { arrayValue: { values: seed.map(toValue) } };
  return { mapValue: { fields: toFields(seed) } };
}

function toFields(seed: { [field: string]: Seed }): Record<string, FirestoreValue> {
  return Object.fromEntries(
    Object.entries(seed).map(([field, value]) => [field, toValue(value)]),
  );
}

/** Replaces the whole document. */
async function seedDocument(path: string, seed: { [field: string]: Seed }) {
  const response = await fetch(`${DOCUMENTS_URL}/${path}`, {
    method: "PATCH",
    headers: OWNER_HEADERS,
    body: JSON.stringify({ fields: toFields(seed) }),
  });
  if (!response.ok) {
    throw new Error(`Seeding ${path} failed (${response.status}): ${await response.text()}`);
  }
}

/** The seeded profile uses UTC, so UTC dates are the app's local dates. */
function dateFromToday(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
}

function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function clockTime(hoursFromNow: number): string {
  return new Date(Date.now() + hoursFromNow * 3_600_000).toISOString().slice(11, 16);
}

/**
 * Today's time of day follows the profile's waking hours, so tests place those
 * hours around the real time instead of faking the clock.
 */
async function seedProfile(
  uid: string,
  { activeDay, evening = false }: { activeDay?: string; evening?: boolean },
) {
  await seedDocument(`users/${uid}/profile/profile`, {
    displayName: "Test User",
    unitSystem: "metric",
    proteinTargetG: 150,
    weeklyGainLb: 0.5,
    timezone: "UTC",
    currency: "USD",
    onboarded: true,
    nutritionSetupComplete: true,
    wakeTime: clockTime(evening ? -13 : -7),
    bedTime: clockTime(evening ? 2 : 9),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...(activeDay ? { activeDayDate: activeDay } : {}),
  });
}

async function seedTodo(uid: string, id: string, seed: { [field: string]: Seed }) {
  await seedDocument(`users/${uid}/todos/${id}`, {
    done: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...seed,
  });
}

async function seedPriorities(
  uid: string,
  date: string,
  priorities: { [field: string]: Seed }[],
) {
  await seedDocument(`users/${uid}/daily/${date}`, {
    localDate: date,
    priorities,
    updatedAt: new Date(),
  });
}

async function readPriorities(page: Page, uid: string, date: string) {
  const fields = await readFirestoreFields(page, `users/${uid}/daily/${date}`);
  const list = fields?.priorities?.arrayValue as
    | { values?: { mapValue: { fields: Record<string, { stringValue: string }> } }[] }
    | undefined;
  return (list?.values ?? []).map(({ mapValue }) =>
    Object.fromEntries(
      Object.entries(mapValue.fields).map(([field, value]) => [field, value.stringValue]),
    ),
  );
}

async function readTodos(page: Page, uid: string) {
  const response = await page.request.get(`${DOCUMENTS_URL}/users/${uid}/todos`, {
    headers: OWNER_HEADERS,
  });
  const body = (await response.json()) as {
    documents?: { fields: Record<string, FirestoreValue> }[];
  };
  return (body.documents ?? []).map(({ fields }) => ({
    title: fields.title?.stringValue,
    done: fields.done?.booleanValue,
    dueDate: fields.dueDate?.stringValue,
    note: fields.note?.stringValue,
  }));
}

/** The page's own button; an open dialog hides the page from this query. */
function endDayButton(page: Page) {
  return page.getByRole("button", { name: "End day" });
}

function dueCard(page: Page) {
  return page.getByRole("region", { name: "Due today" });
}

test.describe("Today", () => {
  let uid: string;
  let today: string;

  test.beforeEach(async ({ page }) => {
    await clearEmulators();
    uid = await signIn(page);
    today = dateFromToday(0);
  });

  test("the morning step takes a suggestion and own text, then starts the day", async ({
    page,
  }) => {
    await seedProfile(uid, {});
    await seedTodo(uid, "invoice", {
      title: "Send invoice",
      dueDate: today,
      priority: "high",
    });
    await page.goto("/today");

    await expect(
      page.getByRole("heading", { name: "What matters most today?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Add Send invoice" }).click();
    await page.getByLabel("Add your own").fill("Call the bank");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const chosen = page.getByRole("list", { name: "Chosen priorities" });
    await expect(chosen.getByRole("listitem")).toHaveCount(2);
    await page.getByRole("button", { name: "Move Call the bank up" }).click();
    await page.getByRole("button", { name: "Start my day" }).click();

    await expect(page.getByRole("checkbox", { name: "Call the bank" })).toBeVisible();
    await expect(page.getByText("0 of 2 done")).toBeVisible();
    await expect
      .poll(async () =>
        (await readPriorities(page, uid, today)).map(({ title, todoId }) => [title, todoId]),
      )
      .toEqual([
        ["Call the bank", undefined],
        ["Send invoice", "invoice"],
      ]);
    const profile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
    expect(profile?.activeDayDate?.stringValue).toBe(today);
    // A todo chosen as a priority is not listed a second time.
    await expect(dueCard(page).getByText("Nothing due today.")).toBeVisible();
  });

  test("choices and typed text survive narrowing the window", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seedProfile(uid, {});
    await seedTodo(uid, "invoice", { title: "Send invoice", dueDate: today });
    await page.goto("/today");
    await page.getByRole("button", { name: "Add Send invoice" }).click();
    await page.getByLabel("Add your own").fill("Half a thought");

    await page.setViewportSize({ width: 390, height: 844 });

    const chosen = page.getByRole("list", { name: "Chosen priorities" });
    await expect(chosen.getByRole("listitem")).toHaveCount(1);
    await expect(chosen).toContainText("Send invoice");
    await expect(page.getByLabel("Add your own")).toHaveValue("Half a thought");
  });

  test("text left in the field is kept, and a fourth priority is refused", async ({
    page,
  }) => {
    await seedProfile(uid, {});
    await seedPriorities(uid, today, [
      { id: "1", title: "First" },
      { id: "2", title: "Second" },
    ]);
    await page.goto("/today");
    const field = page.getByLabel("Add your own");
    await field.fill("Third");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("You have three. Remove one to choose another.")).toBeVisible();
    await expect(field).toBeDisabled();
    await page.getByRole("button", { name: "Remove Third" }).click();
    await field.fill("Typed but not added");
    await page.getByRole("button", { name: "Start my day" }).click();
    await expect(
      page.getByRole("checkbox", { name: "Typed but not added" }),
    ).toBeVisible();
  });

  test("checking a priority completes its todo, and unchecking reopens it", async ({
    page,
  }) => {
    await seedProfile(uid, { activeDay: today });
    await seedTodo(uid, "proposal", { title: "Send proposal", dueDate: today });
    await seedPriorities(uid, today, [
      { id: "p1", title: "Send proposal", todoId: "proposal" },
    ]);
    await page.goto("/today");

    const priority = page.getByRole("checkbox", { name: "Send proposal" });
    await priority.click();
    await expect(priority).toBeChecked();
    await expect(page.getByText("1 of 1 done")).toBeVisible();
    await expect.poll(async () => (await readTodos(page, uid))[0].done).toBe(true);
    expect((await readPriorities(page, uid, today))[0].outcome).toBe("done");

    await priority.click();
    await expect(priority).not.toBeChecked();
    await expect.poll(async () => (await readTodos(page, uid))[0].done).toBe(false);
    expect((await readPriorities(page, uid, today))[0].outcome).toBeUndefined();
  });

  test("a repeating todo gets exactly one next occurrence after undo and redo", async ({
    page,
  }) => {
    await seedProfile(uid, { activeDay: today });
    await seedTodo(uid, "water", {
      title: "Water plants",
      note: "Balcony too",
      dueDate: today,
      recurrence: "daily",
    });
    await page.goto("/today");

    const row = dueCard(page).getByRole("checkbox", { name: "Water plants" });
    await row.click();
    await expect(row).toBeChecked();
    await row.click();
    await expect(row).not.toBeChecked();
    await row.click();
    await expect(row).toBeChecked();

    await expect
      .poll(async () =>
        (await readTodos(page, uid)).sort((a, b) =>
          String(a.dueDate).localeCompare(String(b.dueDate)),
        ),
      )
      .toEqual([
        { title: "Water plants", done: true, dueDate: today, note: "Balcony too" },
        {
          title: "Water plants",
          done: false,
          dueDate: dateFromToday(1),
          note: "Balcony too",
        },
      ]);
  });

  test("unticking a repeating todo takes back the next occurrence", async ({ page }) => {
    await seedProfile(uid, { activeDay: today });
    await seedTodo(uid, "water", {
      title: "Water plants",
      dueDate: today,
      recurrence: "daily",
    });
    await page.goto("/today");

    const row = dueCard(page).getByRole("checkbox", { name: "Water plants" });
    await row.click();
    await expect(row).toBeChecked();
    await expect.poll(async () => (await readTodos(page, uid)).length).toBe(2);
    await row.click();
    await expect(row).not.toBeChecked();
    await dueCard(page).getByRole("button", { name: "Move to tomorrow" }).click();
    await page.getByRole("button", { name: "Move 1 todo", exact: true }).click();
    await expect(dueCard(page).getByText("Nothing due today.")).toBeVisible();

    await expect
      .poll(async () =>
        (await readTodos(page, uid)).map(({ done, dueDate }) => [done, dueDate]),
      )
      .toEqual([[false, dateFromToday(1)]]);
  });

  test("undated and long finished todos are not listed as today's", async ({ page }) => {
    await seedProfile(uid, { activeDay: today });
    await seedTodo(uid, "undated", { title: "Someday idea" });
    await seedTodo(uid, "old", {
      title: "Finished last month",
      done: true,
      completedAt: new Date(Date.now() - 30 * DAY_MS),
    });
    await seedTodo(uid, "late", { title: "Renew passport", dueDate: dateFromToday(-3) });
    await page.goto("/today");

    const card = dueCard(page);
    await expect(card.getByRole("checkbox", { name: "Renew passport" })).toBeVisible();
    await expect(card.getByText("3 days late")).toBeVisible();
    await expect(card.getByRole("link", { name: "1 without a date" })).toHaveAttribute(
      "href",
      "/todos",
    );
    await expect(page.getByText("Someday idea")).toHaveCount(0);
    await expect(page.getByText("Finished last month")).toHaveCount(0);
  });

  test("a past date shows and saves that weekday's routines", async ({ page }) => {
    const yesterday = dateFromToday(-1);
    await seedProfile(uid, { activeDay: today });
    for (const [id, name, date] of [
      ["then", "Stretch", yesterday],
      ["now", "Read", today],
    ]) {
      await seedDocument(`users/${uid}/routines/${id}`, {
        name,
        weekdays: [weekdayOf(date)],
        active: true,
        done: { [today]: true },
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    await page.goto(`/today?date=${yesterday}`);

    const routines = page.getByRole("region", { name: "Routines" });
    const stretch = routines.getByRole("checkbox", { name: "Stretch" });
    await expect(stretch).not.toBeChecked();
    await expect(routines.getByRole("checkbox", { name: "Read" })).toHaveCount(0);
    await expect(dueCard(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "End day" })).toHaveCount(0);

    await stretch.click();
    await expect(stretch).toBeChecked();
    await expect
      .poll(async () => {
        const fields = await readFirestoreFields(page, `users/${uid}/routines/then`);
        const done = fields?.done?.mapValue as { fields: Record<string, unknown> };
        return Object.keys(done.fields).sort();
      })
      .toEqual([yesterday, today]);
  });

  test("the review saves outcomes, carries only the chosen one, and closes the day", async ({
    page,
  }) => {
    await seedProfile(uid, { activeDay: today });
    await seedTodo(uid, "due", { title: "Pay rent", dueDate: today });
    await seedPriorities(uid, today, [
      { id: "p1", title: "Write report", outcome: "done" },
      { id: "p2", title: "Call client", goalId: "goal-1" },
      { id: "p3", title: "Clean desk" },
    ]);
    await page.goto("/today");
    await endDayButton(page).click();

    const dialog = page.getByRole("dialog", { name: "Review your day" });
    const outcome = (title: string, name: string) =>
      dialog.getByRole("group", { name: title }).getByRole("radio", { name, exact: true });
    await expect(outcome("Write report", "Done")).toBeChecked();
    await outcome("Call client", "Partly done").click();
    await outcome("Clean desk", "Not done").click();
    const carry = dialog.getByRole("checkbox", { name: "Carry to tomorrow: Call client" });
    await expect(carry).not.toBeChecked();
    await carry.check();
    await dialog.getByRole("button", { name: "Add a note" }).click();
    await dialog.getByLabel("Note").fill("Good progress");
    await dialog.getByRole("button", { name: "End day" }).click();

    await expect(page.getByRole("heading", { name: "Today is closed" })).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect((await readPriorities(page, uid, today)).map((item) => item.outcome)).toEqual([
      "done",
      "partly_done",
      "not_done",
    ]);
    const daily = await readFirestoreFields(page, `users/${uid}/daily/${today}`);
    expect(daily?.reviewedAt?.timestampValue).toBeTruthy();
    expect(daily?.note?.stringValue).toBe("Good progress");
    const carried = await readPriorities(page, uid, dateFromToday(1));
    expect(carried).toHaveLength(1);
    expect(carried[0]).toMatchObject({
      title: "Call client",
      goalId: "goal-1",
      carriedFrom: today,
    });
    expect(carried[0].id).not.toBe("p2");
    expect(carried[0].outcome).toBeUndefined();
    const profile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
    expect(profile?.activeDayDate).toBeUndefined();
    // Moving due todos is opt-in, so this one stays where it was.
    expect((await readTodos(page, uid))[0].dueDate).toBe(today);

    await page.getByRole("button", { name: "Reopen today" }).click();
    await expect(page.getByRole("checkbox", { name: "Write report" })).toBeChecked();
    await expect
      .poll(async () => {
        const reopened = await readFirestoreFields(page, `users/${uid}/daily/${today}`);
        return [reopened?.reviewedAt, reopened?.note?.stringValue];
      })
      .toEqual([undefined, "Good progress"]);
  });

  test("ending a reopened day again takes back what is no longer carried", async ({
    page,
  }) => {
    await seedProfile(uid, { activeDay: today });
    await seedPriorities(uid, today, [
      { id: "p1", title: "Call client", outcome: "partly_done" },
      { id: "p2", title: "Clean desk", outcome: "not_done" },
    ]);
    await page.goto("/today");
    const dialog = page.getByRole("dialog", { name: "Review your day" });
    const carry = (title: string) =>
      dialog.getByRole("checkbox", { name: `Carry to tomorrow: ${title}` });
    const nextDayTitles = async () =>
      (await readPriorities(page, uid, dateFromToday(1))).map(({ title }) => title);

    await endDayButton(page).click();
    await carry("Call client").check();
    await carry("Clean desk").check();
    await dialog.getByRole("button", { name: "End day" }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(nextDayTitles).toEqual(["Call client", "Clean desk"]);

    await page.getByRole("button", { name: "Reopen today" }).click();
    await endDayButton(page).click();
    await expect(carry("Call client")).toBeChecked();
    await expect(carry("Clean desk")).toBeChecked();
    await dialog
      .getByRole("group", { name: "Call client" })
      .getByRole("radio", { name: "Done", exact: true })
      .click();
    await dialog.getByRole("button", { name: "End day" }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(nextDayTitles).toEqual(["Clean desk"]);
  });

  test("saving the editor keeps changes made elsewhere since it opened", async ({
    page,
  }) => {
    await seedProfile(uid, { activeDay: today });
    await seedPriorities(uid, today, [{ id: "p1", title: "Write report" }]);
    await page.goto("/today");
    await page.getByRole("button", { name: "Edit priorities" }).click();
    const dialog = page.getByRole("dialog", { name: "Choose priorities" });
    await dialog.getByLabel("Add your own").fill("Call client");
    await dialog.getByRole("button", { name: "Add", exact: true }).click();

    // Another device finishes the first one and adds a third.
    await seedPriorities(uid, today, [
      { id: "p1", title: "Write report", outcome: "done" },
      { id: "p9", title: "Buy tickets" },
    ]);
    await expect(dialog.getByText("Buy tickets")).toBeVisible();
    await dialog.getByRole("button", { name: "Save priorities" }).click();
    await expect(dialog).toHaveCount(0);

    await expect
      .poll(async () =>
        (await readPriorities(page, uid, today)).map(({ title, outcome }) => [title, outcome]),
      )
      .toEqual([
        ["Write report", "done"],
        ["Call client", undefined],
        ["Buy tickets", undefined],
      ]);
  });

  test("in the evening, ending the day is the block's main action", async ({ page }) => {
    await seedProfile(uid, { activeDay: today, evening: true });
    await page.goto("/today");
    // One button only: the block's, not the header's.
    await expect(endDayButton(page)).toHaveCount(1);
    await expect(page.locator("header").getByRole("button", { name: "End day" })).toHaveCount(0);
  });

  test("an earlier day left open is reviewed first and leads into today", async ({
    page,
  }) => {
    const yesterday = dateFromToday(-1);
    await seedProfile(uid, { activeDay: yesterday });
    await seedPriorities(uid, yesterday, [{ id: "p1", title: "Finish slides" }]);
    await page.goto("/today");

    await expect(page.getByText(/^You're still on /)).toBeVisible();
    await expect(page.locator("header").getByRole("button", { name: "End day" })).toHaveCount(0);
    await endDayButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Review your day" });
    await dialog.getByRole("radio", { name: "Not done", exact: true }).click();
    await dialog.getByRole("checkbox", { name: /^Carry to .+: Finish slides$/ }).check();
    await dialog.getByRole("button", { name: "End day" }).click();

    await expect(
      page.getByRole("heading", { name: "What matters most today?" }),
    ).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Chosen priorities" }).getByText("Finish slides"),
    ).toBeVisible();
    expect((await readPriorities(page, uid, today))[0].carriedFrom).toBe(yesterday);
  });

  test("the goal reminder goes away once a priority supports the goal", async ({
    page,
  }) => {
    await seedProfile(uid, { activeDay: today });
    await seedDocument(`users/${uid}/goals/launch`, {
      title: "Launch freelance business",
      area: "money",
      state: "active",
      status: "on_track",
      priorityRank: 0,
      deadlineLocalDate: dateFromToday(20),
      supportingMetrics: [],
      milestones: [
        { id: "m1", title: "Pick a name", done: true },
        { id: "m2", title: "Publish portfolio", done: false },
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await page.goto("/today");

    const reminder = page.getByRole("complementary", { name: "Goal reminder" });
    await expect(reminder).toContainText(
      "Nothing today moves Launch freelance business forward. 20 days left.",
    );
    await reminder.getByRole("button", { name: "Add to today" }).click();
    await expect(page.getByRole("checkbox", { name: "Publish portfolio" })).toBeVisible();
    await expect(page.getByText("For Launch freelance business, 20 days left")).toBeVisible();
    await expect(reminder).toHaveCount(0);
  });

  test("on a wide screen a long routine list spans the page", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedProfile(uid, { activeDay: today });
    const seedRoutine = (index: number) =>
      seedDocument(`users/${uid}/routines/r${index}`, {
        name: `Routine ${index}`,
        weekdays: [weekdayOf(today)],
        active: true,
        timeBlock: index % 2 ? "morning" : "evening",
        order: index,
        done: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    for (let index = 0; index < 4; index++) await seedRoutine(index);
    await page.goto("/today");

    const routines = page.getByRole("region", { name: "Routines" });
    const due = dueCard(page);
    await expect(routines.getByRole("checkbox")).toHaveCount(4);
    // A short list sits beside the todos.
    expect((await routines.boundingBox())!.x).toBeGreaterThan((await due.boundingBox())!.x);

    // The open editor stays open while the card moves.
    await page.getByRole("button", { name: "Manage routines" }).click();
    const editor = page.getByRole("dialog", { name: "Manage routines" });
    await editor.getByPlaceholder(/new routine/i).fill("Half typed");
    for (let index = 4; index < 10; index++) await seedRoutine(index);
    await expect(editor.getByText("Routine 9")).toBeVisible();
    await expect(editor.getByPlaceholder(/new routine/i)).toHaveValue("Half typed");
    await editor.getByRole("button", { name: "Close", exact: true }).click();
    await expect(routines.getByRole("checkbox")).toHaveCount(10);
    const routinesBox = (await routines.boundingBox())!;
    const dueBox = (await due.boundingBox())!;
    expect(routinesBox.x).toBe(dueBox.x);
    expect(routinesBox.y).toBeGreaterThan(dueBox.y);
  });

  test("the header fits a 360px phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await seedProfile(uid, { activeDay: today });
    await page.goto("/today");
    await expect(page.getByLabel("Past days")).toBeVisible();
    const endDay = endDayButton(page);
    await expect(endDay).toBeInViewport({ ratio: 1 });
    expect((await endDay.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const main = page.getByRole("main");
    expect(await main.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  });

  test("dialogs open from the bottom on phones and centred on wide screens", async ({
    page,
  }) => {
    // Without movement, a dialog must still end up in the same place.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedProfile(uid, { activeDay: today });
    for (const { width, height } of [
      { width: 360, height: 740 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto("/today");
      await page.getByRole("button", { name: "Choose priorities" }).click();
      const dialog = page.getByRole("dialog", { name: "Choose priorities" });
      await expect(dialog.getByRole("button", { name: "Save priorities" })).toBeInViewport({
        ratio: 1,
      });
      const box = (await dialog.boundingBox())!;
      expect(box.x).toBeCloseTo((width - box.width) / 2, 0);
      if (width < 768) {
        expect(box.width).toBe(width);
        expect(box.y + box.height).toBeCloseTo(height, 0);
      } else {
        expect(box.y).toBeCloseTo((height - box.height) / 2, 0);
      }
      const field = dialog.getByLabel("Add your own");
      if (width < 768) await expect(field).toHaveCSS("font-size", "16px");
    }
  });

  test("a dialog's save button stays above the phone keyboard", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedProfile(uid, { activeDay: today });
    await page.goto("/today");
    await page.getByRole("button", { name: "Choose priorities" }).click();
    const dialog = page.getByRole("dialog", { name: "Choose priorities" });
    await dialog.getByLabel("Add your own").fill("Call the bank");

    // An iPhone keyboard shrinks only the visible area, which tests can't open.
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, "height", { value: window.innerHeight - 336 });
      viewport.dispatchEvent(new Event("resize"));
    });

    const keyboardTop = 844 - 336;
    await expect
      .poll(async () => {
        const box = (await dialog.boundingBox())!;
        return Math.round(box.y + box.height);
      })
      .toBe(keyboardTop);
    const save = (await dialog.getByRole("button", { name: "Save priorities" }).boundingBox())!;
    expect(save.y + save.height).toBeLessThanOrEqual(keyboardTop);
    expect((await dialog.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  });

  test("on a phone the start button stays in reach, clear of quick capture", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await seedProfile(uid, {});
    for (const index of [1, 2, 3, 4, 5]) {
      await seedTodo(uid, `todo-${index}`, { title: `Todo ${index}`, dueDate: today });
    }
    await page.goto("/today");
    const start = page.getByRole("button", { name: "Start my day" });
    await expect(start).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Add Todo 1" }).click();
    await expect(page.getByText("1 of 3 chosen")).toBeInViewport();
    const startBox = (await start.boundingBox())!;
    const captureBox = (await page
      .getByRole("button", { name: "Quick capture" })
      .boundingBox())!;
    expect(startBox.y + startBox.height).toBeLessThanOrEqual(captureBox.y);
  });
});
