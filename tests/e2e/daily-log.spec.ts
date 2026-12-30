import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, readFirestoreFields, signIn } from "./fixtures/auth";

// `signIn` seeds an imperial, UTC profile with today already started.
const DOCUMENTS_URL =
  "http://127.0.0.1:8281/v1/projects/demo-compass-e2e/databases/p-tracker/documents";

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

const today = () => new Date().toISOString().slice(0, 10);

async function seedDaily(uid: string, seed: { [field: string]: Seed }) {
  const response = await fetch(`${DOCUMENTS_URL}/users/${uid}/daily/${today()}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
    body: JSON.stringify({
      fields: toFields({ localDate: today(), updatedAt: new Date(), ...seed }),
    }),
  });
  if (!response.ok) {
    throw new Error(`Seeding failed (${response.status}): ${await response.text()}`);
  }
}

const readDaily = (page: Page, uid: string) =>
  readFirestoreFields(page, `users/${uid}/daily/${today()}`);

// The button is rendered once for phones and once for wider screens.
const saveButton = (page: Page) =>
  page
    .getByRole("button", { name: /^(Save|Update) daily log$/ })
    .filter({ visible: true });

const MEAL = {
  id: "meal-1",
  name: "Eggs",
  calories: 140,
  proteinG: 12,
  carbsG: 0,
  fatG: 10,
  category: "breakfast",
  createdAt: new Date(),
};

test.describe("Daily log", () => {
  let uid: string;

  test.beforeEach(async ({ page }) => {
    await clearEmulators();
    uid = await signIn(page);
  });

  test("saving a note leaves meals and priorities alone and survives reload", async ({
    page,
  }) => {
    await seedDaily(uid, {
      loggedMeals: [MEAL],
      calories: 140,
      proteinG: 12,
      priorities: [{ id: "p1", title: "Write report" }],
      reviewedAt: new Date(),
    });
    await page.goto("/check-in");
    const before = await readDaily(page, uid);

    await page.getByLabel("Note").fill("Backlog feels heavy");
    await saveButton(page).click();
    await expect
      .poll(async () => (await readDaily(page, uid))?.note?.stringValue)
      .toBe("Backlog feels heavy");

    const after = await readDaily(page, uid);
    for (const field of ["loggedMeals", "calories", "proteinG", "priorities", "reviewedAt"]) {
      expect(after?.[field]).toEqual(before?.[field]);
    }
    await page.reload();
    await expect(page.getByLabel("Note")).toHaveValue("Backlog feels heavy");
  });

  test("typing right after opening is kept", async ({ page }) => {
    await seedDaily(uid, { note: "Old note", steps: 4200 });
    await page.goto("/check-in");
    await page.getByLabel("Note").fill("Typed at once");

    await expect(page.getByLabel("Steps")).toHaveValue("4200");
    await expect(page.getByLabel("Note")).toHaveValue("Typed at once");
  });

  test("imperial water is unchanged after saving another field", async ({ page }) => {
    await seedDaily(uid, { waterMl: 500, bodyweightKg: 80.123 });
    await page.goto("/check-in");
    await expect(page.getByLabel("Water")).toHaveValue("16.9");

    await page.getByLabel("Note").fill("Hydrated");
    await saveButton(page).click();
    await expect
      .poll(async () => (await readDaily(page, uid))?.note?.stringValue)
      .toBe("Hydrated");

    const daily = await readDaily(page, uid);
    expect(daily?.waterMl?.integerValue).toBe("500");
    expect(daily?.bodyweightKg?.doubleValue).toBe(80.123);
  });

  test("clearing saved values removes them and nothing else", async ({ page }) => {
    await seedDaily(uid, {
      note: "Remove me",
      mood: 4,
      steps: 4200,
      priorities: [{ id: "p1", title: "Write report" }],
    });
    await page.goto("/check-in");
    const mood = page.getByRole("radiogroup", { name: "Mood" });
    await expect(page.getByLabel("Note")).toHaveValue("Remove me");

    await page.getByLabel("Note").fill("");
    await mood.getByRole("radio", { name: "4" }).click();
    await saveButton(page).click();
    await expect.poll(async () => (await readDaily(page, uid))?.note).toBeUndefined();

    const daily = await readDaily(page, uid);
    expect(daily?.mood).toBeUndefined();
    expect(daily?.steps?.integerValue).toBe("4200");
    expect(daily?.priorities).toBeTruthy();
  });

  test("fits a 360px phone without overlapping rating buttons", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/check-in");
    await expect(page.getByLabel("Note")).toBeVisible();
    // In the tab bar, below the pinned save button.
    const save = (await page.getByRole("button", { name: /^(Save|Update)/ }).boundingBox())!;
    const capture = (await page.getByRole("button", { name: "Quick capture" }).boundingBox())!;
    expect(save.y + save.height).toBeLessThanOrEqual(capture.y);

    const main = page.getByRole("main");
    expect(await main.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);

    for (const name of ["Sleep quality", "Mood"]) {
      const radios = page.getByRole("radiogroup", { name }).getByRole("radio");
      await expect(radios).toHaveCount(5);
      const boxes = await Promise.all(
        (await radios.all()).map(async (radio) => (await radio.boundingBox())!),
      );
      boxes.forEach((box, index) => {
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(360);
        if (index > 0) {
          expect(box.x).toBeGreaterThanOrEqual(boxes[index - 1].x + boxes[index - 1].width);
        }
      });
    }
  });
});
