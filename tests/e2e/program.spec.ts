import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, readFirestoreFields, signIn } from "./fixtures/auth";
import { seedProgram } from "./fixtures/fitness";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
  await seedProgram(uid);
  await page.goto("/workout/program");
  await expect(page.getByRole("heading", { name: "Upper and lower" })).toBeVisible({
    timeout: 20_000,
  });
});

interface Value {
  stringValue?: string;
  integerValue?: string;
  arrayValue?: { values?: Value[] };
  mapValue?: { fields: Record<string, Value> };
}

/** The saved program as "Workout: exercise sets×low-high note". */
async function savedProgram(page: Page) {
  const fields = (await readFirestoreFields(page, `users/${uid}/program/active`)) as unknown as
    | Record<string, Value>
    | undefined;
  return {
    name: fields?.name?.stringValue,
    schedule: fields?.schedule?.mapValue?.fields["1"]?.stringValue,
    workouts: (fields?.sessions?.arrayValue?.values ?? []).map(({ mapValue }) => {
      const { name, exercises } = mapValue!.fields;
      const rows = (exercises.arrayValue?.values ?? []).map(({ mapValue: exercise }) => {
        const { name: title, targetSets, repRangeLow, repRangeHigh, notes } = exercise!.fields;
        return `${title.stringValue} ${targetSets.integerValue}×${repRangeLow.integerValue}-${repRangeHigh.integerValue}${notes ? ` ${notes.stringValue}` : ""}`;
      });
      return `${name.stringValue}: ${rows.join(", ")}`;
    }),
  };
}

const LOWER =
  "Lower body: Back squat 3×5-5, Romanian deadlift 3×8-12, Split squat 3×8-12, Leg curl 3×8-12";

test("shows every workout, and names can be changed", async ({ page }) => {
  await expect(page.getByText("2 workouts, 5 exercises")).toBeVisible();
  await expect(page.getByRole("region", { name: "Lower body" })).toContainText("Back squat3 × 5");

  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Winter plan");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Winter plan" })).toBeVisible();

  await page.getByRole("button", { name: "More for Upper body" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Push day");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Push day" })).toBeVisible();
  await expect.poll(() => savedProgram(page)).toEqual({
    name: "Winter plan",
    schedule: "upper", // The weekly schedule is untouched.
    workouts: [LOWER, "Push day: Bench press 3×8-12"],
  });
});

test("a workout can be added, filled and deleted", async ({ page }) => {
  await page.getByRole("button", { name: "Add workout" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Arms");
  await page.getByRole("dialog").getByRole("button", { name: "Add workout" }).click();
  await page.getByRole("button", { name: "Add exercises in Arms" }).click();
  const editor = page.getByRole("dialog", { name: "Arms" });
  await editor.getByRole("button", { name: "Add exercise" }).click();
  await page.getByRole("searchbox").first().fill("bench press");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Bench Press/i })
    .first()
    .click();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect.poll(async () => (await savedProgram(page)).workouts[2]).toMatch(
    /^Arms: Bench Press.* 3×8-12$/i,
  );

  await page.getByRole("button", { name: "More for Arms" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete Arms?" });
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("region", { name: "Arms" })).toBeVisible();
  await page.getByRole("button", { name: "More for Arms" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("region", { name: "Arms" })).toHaveCount(0);
  await expect.poll(async () => (await savedProgram(page)).workouts).toHaveLength(2);
});

test("exercises can be changed, noted and removed", async ({ page }) => {
  const edit = page.getByRole("button", { name: "Edit exercises in Upper body" });
  const editor = page.getByRole("dialog", { name: "Upper body" });
  const save = editor.getByRole("button", { name: "Save", exact: true });
  await edit.click();
  await editor.getByLabel("Sets").fill("4");
  await editor.getByLabel("Reps").fill("6-10");
  await editor.getByRole("button", { name: "Add note" }).click();
  await editor.getByLabel(/^Note/).fill("Pause at the chest");
  await save.click();
  await expect.poll(async () => (await savedProgram(page)).workouts[1]).toBe(
    "Upper body: Bench press 4×6-10 Pause at the chest",
  );
  await expect(page.getByRole("region", { name: "Upper body" })).toContainText("4 × 6–10");

  // An emptied note used to stop the whole save.
  await edit.click();
  await editor.getByLabel(/^Note/).fill("");
  await save.click();
  await expect(editor).toBeHidden();
  await expect.poll(async () => (await savedProgram(page)).workouts[1]).toBe(
    "Upper body: Bench press 4×6-10",
  );

  await edit.click();
  await editor.getByRole("button", { name: "Remove Bench press" }).click();
  await save.click();
  await expect(page.getByRole("region", { name: "Upper body" })).toContainText("No exercises yet.");
});

test("switching asks before replacing the program", async ({ page }) => {
  await page.getByRole("button", { name: "Switch program" }).click();
  const dialog = page.getByRole("dialog", { name: "Switch program" });
  await dialog.getByRole("button", { name: /^Push\/Pull\/Legs/ }).click();
  await dialog.getByRole("button", { name: "Use this program" }).click();
  const confirm = page.getByRole("dialog", { name: "Replace Upper and lower?" });
  await confirm.getByRole("button", { name: "Cancel" }).click();
  expect((await savedProgram(page)).name).toBe("Upper and lower");
  await dialog.getByRole("button", { name: "Use this program" }).click();
  await confirm.getByRole("button", { name: "Replace" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "Push/Pull/Legs" })).toBeVisible();
  const saved = await savedProgram(page);
  expect(saved.workouts).toHaveLength(6);
  expect(saved.schedule).toBeUndefined();
});

test("a change made offline is kept and saved later", async ({ page, context }) => {
  await context.setOffline(true);
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Offline plan");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Offline plan" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await context.setOffline(false);
  await expect.poll(async () => (await savedProgram(page)).name, { timeout: 20_000 }).toBe(
    "Offline plan",
  );
});
