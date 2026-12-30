import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, readFirestoreFields, seedUserDocument, signIn } from "./fixtures/auth";
import { seedWorkout } from "./fixtures/fitness";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
  await seedWorkout(uid);
  await setUnits("metric");
  await page.goto("/workout/live");
  await expect(page.getByRole("heading", { name: "Back squat" })).toBeVisible({ timeout: 20_000 });
});

async function setUnits(unitSystem: "metric" | "imperial") {
  await seedUserDocument(uid, "profile/profile", {
    displayName: "Tester",
    unitSystem,
    timezone: "UTC",
    onboarded: true,
    nutritionSetupComplete: true,
    currency: "USD",
    routineTimeBlocks: [],
    proteinTargetG: 180,
    weeklyGainLb: 0.5,
    activeDayDate: new Date().toISOString().slice(0, 10),
  });
}

const dock = (page: Page) => page.getByRole("region", { name: "Log a set" });
const weight = (page: Page) => dock(page).getByRole("textbox", { name: /^Weight/ });
const reps = (page: Page) => dock(page).getByRole("textbox", { name: /^Reps/ });
const mySets = (page: Page) => page.getByRole("region", { name: "Your sets" });
/** Two quick taps count as one, so leave a pause between sets like a person does. */
async function log(page: Page, name: string) {
  await page.waitForTimeout(650);
  await dock(page).getByRole("button", { name, exact: true }).click();
}

async function savedSets(page: Page, session = "live") {
  const fields = await readFirestoreFields(page, `users/${uid}/sessions/${session}`);
  const values = (fields?.sets as unknown as {
    arrayValue?: { values?: { mapValue: { fields: Record<string, Record<string, unknown>> } }[] };
  })?.arrayValue?.values;
  return (values ?? []).map(({ mapValue: { fields: set } }) => {
    const number = (field?: Record<string, unknown>) =>
      field ? Number(field.integerValue ?? field.doubleValue) : undefined;
    return [set.exerciseId.stringValue, number(set.weightKg), number(set.reps), number(set.rpe)];
  });
}

test("each tap logs one set, filled in from the last", async ({ page }) => {
  await expect(page.getByText("1 of 9 sets logged")).toBeVisible();
  await expect(page.getByText("Set 2 of 3, aim for 6 to 8 reps")).toBeVisible();
  await expect(page.getByText("Best set last time: 80 kg × 8")).toBeVisible();
  await expect(weight(page)).toHaveValue("82.5");
  await expect(reps(page)).toHaveValue("7");

  await dock(page).getByRole("button", { name: "More weight" }).click();
  await dock(page).getByRole("button", { name: "Less reps" }).click();
  await dock(page).getByRole("button", { name: /^Add RPE/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "9", exact: true }).click();
  // An accidental double tap must not log two sets.
  await dock(page).getByRole("button", { name: "Log set 2", exact: true }).dblclick();
  await expect(mySets(page)).toContainText("85 kg × 6");
  await expect(mySets(page).getByRole("listitem")).toHaveCount(2);
  await expect.poll(() => savedSets(page)).toEqual([
    ["back-squat", 82.5, 7, undefined],
    ["back-squat", 85, 6, 9],
  ]);

  await log(page, "Log set 3");
  await expect(page.getByText("Back squat is done.")).toBeVisible();
  await dock(page).getByRole("button", { name: "One more set" }).click();
  await log(page, "Log set 4");
  await dock(page).getByRole("button", { name: "Next exercise" }).click();
  await expect(page.getByRole("heading", { name: "Romanian deadlift" })).toBeVisible();
  await expect(weight(page)).toHaveValue("70");
});

test("a logged set stays on screen, and typing is kept, while it syncs", async ({ page }) => {
  await mySets(page).evaluate((card) => {
    const counts: number[] = [];
    (window as unknown as { counts: number[] }).counts = counts;
    new MutationObserver(() => counts.push(card.querySelectorAll("li").length)).observe(card, {
      childList: true,
      subtree: true,
    });
  });
  await dock(page).getByRole("button", { name: "Log set 2", exact: true }).click();
  await expect(dock(page).getByRole("button", { name: "Log set 3", exact: true })).toBeVisible();
  await weight(page).fill("90");
  await expect.poll(async () => (await savedSets(page)).length).toBe(2);
  await page.waitForTimeout(1500);
  await expect(weight(page)).toHaveValue("90");
  const counts = await page.evaluate(() => (window as unknown as { counts: number[] }).counts);
  expect([...new Set(counts)]).toEqual([2]);
});

test("several sets can be logged at once, and any exercise picked", async ({ page }) => {
  const list = page.getByRole("region", { name: "Exercises" });
  await list.getByRole("button", { name: /Split squat/ }).click();
  await dock(page).getByRole("button", { name: /at once, change/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "3", exact: true }).click();
  await log(page, "Log sets 1–3");
  await expect(page.getByText("Split squat is done.")).toBeVisible();
  await expect.poll(async () => (await savedSets(page)).length).toBe(4);
  await dock(page).getByRole("button", { name: "Next exercise" }).click();
  await expect(page.getByRole("heading", { name: "Back squat" })).toBeVisible();
});

test("a blank weight is asked for instead of saved as zero", async ({ page }) => {
  await weight(page).fill("");
  await log(page, "Log set 2");
  await expect(page.getByText("Enter the weight. Use 0 for bodyweight.")).toBeVisible();
  await expect(weight(page)).toBeFocused();
  expect(await savedSets(page)).toHaveLength(1);
});

test("a saved set can be changed and deleted", async ({ page }) => {
  await mySets(page).getByRole("button", { name: /Set 1/ }).click();
  const dialog = page.getByRole("dialog", { name: "Set 1 of Back squat" });
  await dialog.getByRole("textbox", { name: /^Reps/ }).fill("5");
  await dialog.getByLabel("RPE, optional").selectOption("10");
  await dialog.getByRole("button", { name: "Save set" }).click();
  await expect(dialog).toBeHidden();
  await expect(mySets(page)).toContainText("82.5 kg × 5");
  await expect.poll(() => savedSets(page)).toEqual([["back-squat", 82.5, 5, 10]]);

  await mySets(page).getByRole("button", { name: /Set 1/ }).click();
  await dialog.getByRole("button", { name: "Delete set" }).click();
  await page
    .getByRole("dialog", { name: "Delete this set?" })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(mySets(page)).toHaveCount(0);
  await expect.poll(() => savedSets(page)).toEqual([]);
});

test("pounds step by five and do not drift", async ({ page }) => {
  await setUnits("imperial");
  await expect(weight(page)).toHaveValue("182");
  await log(page, "Log set 2");
  await expect.poll(async () => (await savedSets(page))[1]).toEqual(["back-squat", 82.5, 7, undefined]);
  await dock(page).getByRole("button", { name: "More weight" }).click();
  await expect(weight(page)).toHaveValue("187");
});

test("an exercise can be added, and the plan edited", async ({ page }) => {
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByRole("dialog").getByRole("searchbox").first().fill("bench press");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Bench Press/i })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 2, name: /^Bench Press/i })).toBeVisible();
  await expect(page.getByText(/Not in the plan/)).toBeVisible();
  await page.getByRole("button", { name: "More for this workout" }).click();
  await page.getByRole("menuitem", { name: "Edit plan" }).click();
  await expect(page.getByRole("dialog", { name: "Edit this session" })).toBeVisible();
});

test("finishing early asks first, then shows what was done", async ({ page, isMobile }) => {
  const tabBar = page.getByRole("navigation", { name: "Primary" });
  if (isMobile) await expect(tabBar).toHaveCount(0);
  await page.getByRole("button", { name: "Finish workout" }).click();
  const confirm = page.getByRole("dialog", { name: "Finish now?" });
  await expect(confirm).toContainText("8 planned sets are not logged yet.");
  await confirm.getByRole("button", { name: "Keep going" }).click();
  await expect(confirm).toBeHidden();
  await page.getByRole("button", { name: "Finish workout" }).click();
  await confirm.getByRole("button", { name: "Finish workout" }).click();

  const summary = page.getByRole("region", { name: "Workout finished" });
  await expect(summary).toContainText(/1set in 3\d minutes/);
  await expect(page.getByRole("region", { name: "Back squat" })).toContainText("82.5 kg × 7");
  await expect(page.getByRole("button", { name: /Set 1/ })).toHaveCount(0);
  await expect(dock(page)).toHaveCount(0);
  if (isMobile) await expect(tabBar).toBeVisible();
});

test.describe("without a connection", () => {
  test("sets are kept on the device and sync by themselves", async ({ page, context }) => {
    await context.setOffline(true);
    await expect(page.getByText("You are offline. Keep logging.")).toBeVisible();
    await log(page, "Log set 2");
    await expect(page.getByText(/1 set is saved on this device/)).toBeVisible();
    await expect(mySets(page)).toContainText("Waiting to sync");
    expect(await savedSets(page)).toHaveLength(1);

    // A set that is already saved cannot change until there is a connection.
    await mySets(page).getByRole("button", { name: /Set 1/ }).click();
    const dialog = page.getByRole("dialog", { name: "Set 1 of Back squat" });
    await expect(dialog).toContainText("You are offline.");
    await expect(dialog.getByRole("button", { name: "Save set" })).toBeDisabled();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Finish workout" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Finish workout" }).click();
    await expect(page.getByText(/Finishing needs a connection/)).toBeVisible();

    await context.setOffline(false);
    await expect.poll(async () => (await savedSets(page)).length, { timeout: 20_000 }).toBe(2);
    await expect(page.getByText("You are offline. Keep logging.")).toHaveCount(0);
    await expect(mySets(page)).not.toContainText("Waiting to sync");
  });

  test("sets survive the workout being finished elsewhere", async ({ page, context }) => {
    await context.setOffline(true);
    await log(page, "Log set 2");
    await expect(mySets(page)).toContainText("Waiting to sync");
    const response = await page.request.patch(
      `http://127.0.0.1:8281/v1/projects/demo-compass-e2e/databases/p-tracker/documents/users/${uid}/sessions/live?updateMask.fieldPaths=status`,
      {
        headers: { Authorization: "Bearer owner" },
        data: { fields: { status: { stringValue: "completed" } } },
      },
    );
    expect(response.ok()).toBe(true);
    await context.setOffline(false);
    await expect(page.getByText("This workout was finished somewhere else.")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole("region", { name: "Sets on this device" })).toContainText(
      "82.5 kg × 7",
    );
    await page.getByRole("button", { name: "Save them as a new workout" }).click();
    await expect(page.getByRole("heading", { name: "Recovered Lower body" })).toBeVisible({
      timeout: 20_000,
    });
    await expect(mySets(page)).toContainText("82.5 kg × 7");
    expect(await savedSets(page)).toHaveLength(1);
  });
});
