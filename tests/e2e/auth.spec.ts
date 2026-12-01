import { test, expect } from "@playwright/test";
import {
  clearEmulators,
  completeOnboarding,
  signInWithoutOnboarding,
  signIn,
  readFirestoreFields,
} from "./fixtures/auth";

test.beforeEach(async () => {
  await clearEmulators();
});

test("email/password sign-in lands on the app shell", async ({ page }) => {
  await signIn(page);
  // Either home (/) or today (/today) is acceptable depending on default routing.
  await expect(page).toHaveURL(/\/(today)?$/);
  // Look for the Home nav item — present in both the sidebar (desktop) and
  // the bottom tab bar (mobile). Whichever is visible counts.
  await expect(page.getByRole("link", { name: /^home$/i }).first()).toBeVisible();
});

test("invalid credentials surface an inline error", async ({ page }) => {
  await page.goto("/login");
  await page.getByPlaceholder(/you@example/i).fill("ghost@compass.test");
  await page.getByPlaceholder(/•+/).fill("wrong-password");
  await page.getByRole("button", { name: /^sign in$/i }).click();
  // Next.js adds a permanent role="alert" route announcer — scope to the
  // form's red error banner specifically.
  await expect(
    page.locator('[role="alert"]:not(#__next-route-announcer__)'),
  ).toBeVisible();
});

test("signed-in user can complete onboarding", async ({ page }) => {
  // This test specifically exercises the wizard, so don't pre-seed.
  const uid = await signInWithoutOnboarding(
    page,
    `onboarding-${Date.now()}@compass.test`,
  );
  const profilePath = `users/${uid}/profile/profile`;
  expect(await readFirestoreFields(page, profilePath)).toBeNull();
  await expect(page.getByText(/step 1 of 6/i)).toBeVisible({ timeout: 10_000 });

  await completeOnboarding(page, { requireWizard: true, currency: "EUR" });
  await expect(page.getByText(/welcome to compass/i)).not.toBeVisible();

  const profile = await readFirestoreFields(page, profilePath);
  expect(profile?.onboarded?.booleanValue).toBe(true);
  expect(profile?.displayName?.stringValue).toBeTruthy();
  expect(profile?.unitSystem?.stringValue).toBe("metric");
  expect(profile?.timezone?.stringValue).toEqual(expect.any(String));
  expect(profile?.currency?.stringValue).toBe("EUR");
  expect(profile?.createdAt?.timestampValue).toEqual(expect.any(String));
  expect(profile?.routineTimeBlocks).toBeTruthy();
  expect(profile?.nutritionSetupComplete?.booleanValue).toBe(true);
  expect(profile?.activeDayDate?.stringValue).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(profile?.calorieTargetKcal?.integerValue).toBe("3035");
  expect(profile?.proteinTargetG?.integerValue).toBe("128");
  expect(profile?.carbTargetG?.integerValue).toBe("441");
  expect(profile?.fatTargetG?.integerValue).toBe("84");
  const savedTargetProfile = profile?.nutritionTargetProfile as unknown as
    | { mapValue?: { fields?: Record<string, Record<string, unknown>> } }
    | undefined;
  expect(savedTargetProfile?.mapValue?.fields?.method?.stringValue).toBe("mifflin_st_jeor_1990");
  expect(profile?.wakeTime).toBeUndefined();
  expect(profile?.bedTime).toBeUndefined();

  // A fresh account has its profile only; it doesn't inherit the old starter plan.
  expect(await readFirestoreFields(page, `users/${uid}/program/active`)).toBeNull();

  await page.goto("/money");
  await expect(page.getByRole("heading", { name: "Finances" })).toBeVisible();
  await expect(page.getByText("€0.00").first()).toBeVisible();
  await expect
    .poll(async () => {
      const savedProfile = await readFirestoreFields(page, profilePath);
      return savedProfile?.currency?.stringValue;
    })
    .toBe("EUR");

  await page.goto("/settings");
  await page.getByLabel(/reporting currency/i).selectOption("USD");
  await expect
    .poll(async () => {
      const savedProfile = await readFirestoreFields(page, profilePath);
      return savedProfile?.currency?.stringValue;
    })
    .toBe("USD");

  await page.goto("/money");
  await expect(page.getByText("$0.00").first()).toBeVisible();
});
