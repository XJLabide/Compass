import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, readFirestoreFields, signIn } from "./fixtures/auth";
import { seedProgram } from "./fixtures/fitness";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

const use = (page: Page, name: string) =>
  page.getByRole("button", { name: `Use this program: ${name}` });
const savedName = async (page: Page) =>
  (
    (await readFirestoreFields(page, `users/${uid}/program/active`)) as unknown as
      | { name?: { stringValue?: string } }
      | undefined
  )?.name?.stringValue;

test("a program can be picked by days, then becomes the next workout", async ({ page }) => {
  await page.goto("/fitness");
  await page.getByRole("link", { name: "6 days" }).click();
  const card = page.getByRole("region", { name: "Push/Pull/Legs" });
  await expect(card).toBeInViewport();
  await expect(card).toContainText("Push A and B");
  await expect(card).toContainText("1 rest day");
  await expect(page.getByRole("region", { name: "Full Body 3x" })).toContainText(
    "Full Body A, B and C6 to 7 exercises",
  );

  await use(page, "Push/Pull/Legs").click();
  const next = page.getByRole("heading", { name: "Push A" });
  await expect(next).toBeFocused();
  await expect(next).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Programs" })).toHaveCount(0);
  expect(await savedName(page)).toBe("Push/Pull/Legs");
});

test("the Program page offers the same programs, or a blank one", async ({ page }) => {
  await page.goto("/workout/program");
  await expect(use(page, "Bro Split")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Build your own" }).click();
  await expect(page.getByRole("heading", { name: "My Program" })).toBeFocused();
  await expect(page.getByRole("region", { name: "Day 1" })).toContainText("No exercises yet.");
  await expect(use(page, "Bro Split")).toHaveCount(0);
});

test("offline nothing is saved, and it can be tried again", async ({ page, context }) => {
  await page.goto("/fitness");
  await expect(use(page, "Upper/Lower")).toBeVisible();
  await context.setOffline(true);
  await use(page, "Upper/Lower").click();
  await expect(page.getByText("Couldn't save your program.")).toBeInViewport();
  await context.setOffline(false);
  await use(page, "Upper/Lower").click();
  await expect(page.getByRole("heading", { name: "Upper A" })).toBeVisible({ timeout: 20_000 });
});

test("a program this page never heard about is not replaced", async ({ page, context }) => {
  await page.goto("/fitness");
  await expect(use(page, "Upper/Lower")).toBeVisible();
  // Back online the page can save, but no longer hears about changes.
  await context.setOffline(true);
  await page.route("**/Listen/**", (route) => route.abort());
  await seedProgram(uid);
  await context.setOffline(false);
  await use(page, "Upper/Lower").click();
  await expect(page.getByText("Couldn't save your program.")).toBeVisible({ timeout: 20_000 });
  expect(await savedName(page)).toBe("Upper and lower");
});
