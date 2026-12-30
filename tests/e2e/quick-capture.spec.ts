import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, readFirestoreFields, seedUserDocument, signIn } from "./fixtures/auth";
import { daysAgo } from "./fixtures/home";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

const setProfile = (unitSystem: string, more: Record<string, string> = {}) =>
  seedUserDocument(uid, "profile/profile", {
    displayName: "Tester",
    unitSystem,
    timezone: "UTC",
    onboarded: true,
    nutritionSetupComplete: true,
    currency: "USD",
    routineTimeBlocks: [],
    proteinTargetG: 180,
    weeklyGainLb: 0.5,
    activeDayDate: daysAgo(0),
    ...more,
  });

/** From the tab bar on phones, and from the sidebar on wide screens. */
async function capture(page: Page, kind: string) {
  await page.getByRole("button", { name: "Quick capture" }).click({ timeout: 20_000 });
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: kind }).click();
  return dialog;
}

const daily = async (page: Page, field: string) => {
  const value = (await readFirestoreFields(page, `users/${uid}/daily/${daysAgo(0)}`))?.[field];
  return value ? Number(value.integerValue ?? value.doubleValue) : undefined;
};

test("water adds up through the day, also offline", async ({ page, context }) => {
  await setProfile("metric");
  await page.goto("/today");
  let dialog = await capture(page, "Water");
  await dialog.getByRole("button", { name: "500 ml" }).click();
  await dialog.getByRole("button", { name: "Add water" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => daily(page, "waterMl")).toBe(500);

  dialog = await capture(page, "Water");
  await expect(dialog.getByText("500 ml so far today")).toBeVisible();
  await context.setOffline(true);
  await dialog.getByLabel(/^Water to add/).fill("250");
  await dialog.getByRole("button", { name: "Add water" }).click();
  await expect(dialog).toBeHidden();
  await context.setOffline(false);
  await expect.poll(() => daily(page, "waterMl"), { timeout: 20_000 }).toBe(750);
});

test("weight and mood are saved for the day in progress", async ({ page }) => {
  await setProfile("metric");
  await page.goto("/today");
  let dialog = await capture(page, "Weight");
  await expect(dialog.getByRole("button", { name: "Save weight" })).toBeDisabled();
  await dialog.getByLabel(/^Weight/).fill("72.4");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  dialog = await capture(page, "Mood");
  await dialog.getByRole("button", { name: "Good" }).click();
  await expect(dialog).toBeHidden();
  await expect
    .poll(async () => [await daily(page, "bodyweightKg"), await daily(page, "mood")])
    .toEqual([72.4, 4]);
});

test("an expense comes off the cash wallet", async ({ page }) => {
  await setProfile("metric");
  await page.goto("/today");
  const dialog = await capture(page, "Expense");
  await dialog.getByLabel(/^Amount/).fill("12.50");
  await expect(dialog.getByLabel("Paid from")).not.toHaveValue("");
  await dialog.getByRole("button", { name: "Save expense" }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/money");
  await expect(page.getByText("12.50").first()).toBeVisible({ timeout: 20_000 });
});

test("each opening starts on the choices, and it fits a phone", async ({ page, isMobile }) => {
  await setProfile("imperial");
  await page.goto("/today");
  for (const kind of ["Todo", "Expense", "Water", "Weight", "Mood"]) {
    const dialog = await capture(page, kind);
    await expect(dialog.getByRole("button", { name: kind, exact: true })).toHaveCount(0);
    if (isMobile) {
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 640 });
        const broken = await dialog.evaluate((root) =>
          [...root.querySelectorAll<HTMLElement>("*")]
            .filter((element) => {
              const box = element.getBoundingClientRect();
              if (box.width < 2 || box.height < 2) return false;
              const size = parseFloat(getComputedStyle(element).fontSize);
              return (
                box.right > innerWidth + 1 ||
                size < 12 ||
                (element.matches("button, input, select") && box.height < 43.5) ||
                (element.matches("input, select") && size < 16)
              );
            })
            .map((element) => element.outerHTML.slice(0, 80)),
        );
        expect(broken, `${kind} at ${width}`).toEqual([]);
      }
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
});
