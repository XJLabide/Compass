import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, signIn } from "./fixtures/auth";

const DOCUMENTS_URL =
  "http://127.0.0.1:8281/v1/projects/demo-compass-e2e/databases/p-tracker/documents";
const OWNER_HEADERS = {
  "Content-Type": "application/json",
  Authorization: "Bearer owner",
};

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
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

async function seedTodo(uid: string, seed: { [field: string]: Seed }) {
  await seedDocument(`users/${uid}/todos/water`, {
    title: "Water plants",
    done: false,
    dueDate: dateFromToday(0),
    recurrence: "daily",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...seed,
  });
}

async function readTodos(page: Page, uid: string) {
  const response = await page.request.get(`${DOCUMENTS_URL}/users/${uid}/todos`, {
    headers: OWNER_HEADERS,
  });
  const body = (await response.json()) as {
    documents?: { fields: Record<string, FirestoreValue> }[];
  };
  return (body.documents ?? [])
    .map(({ fields }) => ({
      done: fields.done?.booleanValue,
      dueDate: fields.dueDate?.stringValue,
      column: fields.projectColumnId?.stringValue,
    }))
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
}

async function expectOneNextOccurrence(
  page: Page,
  uid: string,
  columns: { completed?: string; next?: string } = {},
) {
  await expect
    .poll(() => readTodos(page, uid))
    .toEqual([
      { done: true, dueDate: dateFromToday(0), column: columns.completed },
      { done: false, dueDate: dateFromToday(1), column: columns.next },
    ]);
}

test.describe("Completing a repeating todo", () => {
  let uid: string;

  test.beforeEach(async ({ page }) => {
    await clearEmulators();
    uid = await signIn(page);
  });

  test("on the dashboard creates one next occurrence", async ({ page }) => {
    await seedTodo(uid, {});
    await page.goto("/");

    await page
      .getByRole("region", { name: "Todos" })
      .getByRole("button", { name: "Mark as done" })
      .click();

    await expectOneNextOccurrence(page, uid);
  });

  test("on the calendar creates one next occurrence", async ({ page }) => {
    await seedTodo(uid, {});
    await page.goto("/calendar");

    // The agenda view (mobile) also lists tomorrow's copy under the same name.
    await page.getByRole("button", { name: "Toggle Water plants" }).first().click();

    await expectOneNextOccurrence(page, uid);
  });

  for (const { name, column, tab, nextColumn } of [
    { name: "keeps the next copy in its column", column: "doing", tab: "Doing", nextColumn: "doing" },
    { name: "from Done puts the next copy in an open column", column: "done", tab: "Done", nextColumn: "backlog" },
  ]) {
    test(`on a project board ${name}`, async ({ page, isMobile }) => {
      await seedDocument(`users/${uid}/projects/garden`, {
        name: "Garden",
        type: "dev",
        archived: false,
        columns: [
          { id: "backlog", name: "Backlog", order: 0 },
          { id: "doing", name: "Doing", order: 1 },
          { id: "done", name: "Done", order: 2 },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await seedTodo(uid, {
        projectId: "garden",
        projectColumnId: column,
        projectOrder: 1000,
      });
      await page.goto("/projects");
      await page.getByRole("button", { name: "Open", exact: true }).click();
      // Mobile shows one column at a time.
      if (isMobile) await page.getByRole("button", { name: `${tab} · 1` }).click();

      await page
        .getByRole("button", { name: "Complete Water plants", exact: true })
        .click();

      await expectOneNextOccurrence(page, uid, { completed: "done", next: nextColumn });
    });
  }

  test("reopening a weekly card keeps a next copy moved to another column", async ({
    page,
    isMobile,
  }) => {
    await seedDocument(`users/${uid}/projects/garden`, {
      name: "Garden",
      type: "dev",
      archived: false,
      columns: [
        { id: "backlog", name: "Backlog", order: 0 },
        { id: "doing", name: "Doing", order: 1 },
        { id: "done", name: "Done", order: 2 },
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await seedTodo(uid, {
      recurrence: "weekly",
      projectId: "garden",
      projectColumnId: "backlog",
      projectOrder: 1000,
    });
    await page.goto("/projects");
    await page.getByRole("button", { name: "Open", exact: true }).click();
    await page.getByRole("button", { name: "Complete Water plants", exact: true }).click();
    await expect
      .poll(() => readTodos(page, uid))
      .toEqual([
        { done: true, dueDate: dateFromToday(0), column: "done" },
        { done: false, dueDate: dateFromToday(7), column: "backlog" },
      ]);

    // Another device moves next week's copy.
    const listed = await page.request.get(`${DOCUMENTS_URL}/users/${uid}/todos`, {
      headers: OWNER_HEADERS,
    });
    const { documents } = (await listed.json()) as { documents: { name: string }[] };
    const copyId = documents
      .map(({ name }) => name.split("/").pop())
      .find((id) => id !== "water");
    const moved = await page.request.patch(
      `${DOCUMENTS_URL}/users/${uid}/todos/${copyId}` +
        "?updateMask.fieldPaths=projectColumnId&updateMask.fieldPaths=updatedAt",
      {
        headers: OWNER_HEADERS,
        data: {
          fields: toFields({ projectColumnId: "doing", updatedAt: new Date() }),
        },
      },
    );
    expect(moved.ok()).toBe(true);

    // Wait for the move to reach the page. Mobile shows one column at a time.
    if (isMobile) {
      await expect(page.getByRole("button", { name: "Doing · 1" })).toBeVisible();
      await page.getByRole("button", { name: "Done · 1" }).click();
    } else {
      const doing = page
        .locator("section")
        .filter({ has: page.getByRole("button", { name: "Doing", exact: true }) })
        .last();
      await expect(doing.getByRole("heading", { name: "Water plants" })).toBeVisible();
    }
    await page.getByRole("button", { name: "Reopen Water plants", exact: true }).click();

    await expect
      .poll(() => readTodos(page, uid))
      .toEqual([
        { done: false, dueDate: dateFromToday(0), column: "backlog" },
        { done: false, dueDate: dateFromToday(7), column: "doing" },
      ]);
  });
});
