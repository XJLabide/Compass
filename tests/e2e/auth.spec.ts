import { test, expect, type Page } from "@playwright/test";
import {
  clearEmulators,
  completeOnboarding,
  signInAs,
  signInWithoutOnboarding,
  signIn,
  readFirestoreFields,
} from "./fixtures/auth";

async function seedPrivateGoalAndCalendar(page: Page, uid: string, label: string) {
  const base =
    `http://127.0.0.1:8281/v1/projects/demo-compass-e2e/databases/p-tracker/documents/users/${uid}`;
  const timestamp = new Date().toISOString();
  const goalResponse = await page.request.patch(`${base}/goals/private-goal`, {
    headers: { Authorization: "Bearer owner" },
    data: {
      fields: {
        title: { stringValue: `${label} private goal` },
        area: { stringValue: "fitness" },
        state: { stringValue: "active" },
        status: { stringValue: "needs_data" },
        priorityRank: { integerValue: "0" },
        supportingMetrics: { arrayValue: { values: [] } },
        milestones: { arrayValue: { values: [] } },
        createdAt: { timestampValue: timestamp },
        updatedAt: { timestampValue: timestamp },
      },
    },
  });
  expect(goalResponse.ok()).toBeTruthy();

  const calendarResponse = await page.request.patch(
    `${base}/calendarItems/private-event`,
    {
      headers: { Authorization: "Bearer owner" },
      data: {
        fields: {
          type: { stringValue: "event" },
          title: { stringValue: `${label} private event` },
          active: { booleanValue: true },
          recurrence: { stringValue: "none" },
          date: { stringValue: new Date().toISOString().slice(0, 10) },
          createdAt: { timestampValue: timestamp },
          updatedAt: { timestampValue: timestamp },
        },
      },
    },
  );
  expect(calendarResponse.ok()).toBeTruthy();
}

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
  // Signing in creates a starter profile, which may already be there.
  const starter = await readFirestoreFields(page, profilePath);
  expect(starter?.onboarded?.booleanValue).not.toBe(true);
  await expect(page.getByText(/step 1 of 6/i)).toBeVisible({ timeout: 10_000 });

  await completeOnboarding(page, { requireWizard: true, currency: "EUR" });
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Setup closes once the profile is on the device, before the server has it.
  await expect
    .poll(async () => (await readFirestoreFields(page, profilePath))?.onboarded?.booleanValue)
    .toBe(true);
  const profile = await readFirestoreFields(page, profilePath);
  expect(profile?.displayName?.stringValue).toBeTruthy();
  expect(profile?.unitSystem?.stringValue).toBe("metric");
  expect(profile?.timezone?.stringValue).toEqual(expect.any(String));
  expect(profile?.currency?.stringValue).toBe("EUR");
  expect(profile?.createdAt?.timestampValue).toEqual(expect.any(String));
  expect(profile?.routineTimeBlocks).toBeTruthy();
  expect(profile?.nutritionSetupComplete?.booleanValue).toBe(true);
  // Setup does not start the day. That only happens on Today, where it ends.
  expect(profile?.activeDayDate).toBeUndefined();
  await expect(page).toHaveURL(/\/today$/);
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

  await page.getByRole("button", { name: /^start/i }).first().click();
  await expect
    .poll(async () => (await readFirestoreFields(page, profilePath))?.activeDayDate?.stringValue)
    .toMatch(/^\d{4}-\d{2}-\d{2}$/);

  await page.goto("/money");
  await expect(page.getByRole("heading", { name: "Finances" })).toBeVisible();
  await expect(page.getByLabel(/^Amount/)).toBeVisible();
  await expect(page.getByText("EUR", { exact: true })).toBeVisible();
  await expect
    .poll(async () => {
      const savedProfile = await readFirestoreFields(page, profilePath);
      return savedProfile?.currency?.stringValue;
    })
    .toBe("EUR");

  await page.goto("/settings#preferences");
  await page.getByLabel(/reporting currency/i).selectOption("USD");
  await expect
    .poll(async () => {
      const savedProfile = await readFirestoreFields(page, profilePath);
      return savedProfile?.currency?.stringValue;
    })
    .toBe("USD");

  await page.goto("/money");
  await expect(page.getByText("USD", { exact: true })).toBeVisible();
});

test("onboarding finished offline is kept and saved after reconnecting", async ({ page, context }) => {
  const uid = await signInWithoutOnboarding(page, `onboarding-offline-${Date.now()}@compass.test`);
  await expect(page.getByText(/step 1 of 6/i)).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: /metric/i }).click();
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /^build muscle\b/i }).click();
  await page.getByRole("button", { name: /steady gain/i }).click();
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByLabel(/^age/i).fill("30");
  await page.getByRole("button", { name: /^male$/i }).click();
  await page.getByRole("spinbutton", { name: /^height cm$/i }).fill("180");
  await page.getByRole("spinbutton", { name: /^current weight kg$/i }).fill("80");
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /^active\b/i }).click();
  await page.getByRole("button", { name: /^next$/i }).click();
  await expect(page.getByText(/step 6 of 6/i)).toBeVisible();

  await context.setOffline(true);
  await page.getByRole("button", { name: /finish setup/i }).click();
  // The profile is stored on the device first, so setup can close straight away.
  await expect(page.getByRole("dialog")).toBeHidden();
  const readOnboarded = async () =>
    (await readFirestoreFields(page, `users/${uid}/profile/profile`))
      ?.nutritionSetupComplete?.booleanValue;
  expect(await readOnboarded()).not.toBe(true);

  await context.setOffline(false);
  await expect.poll(readOnboarded, { timeout: 20_000 }).toBe(true);
});

test("delete everything shows a visible error when Firestore stalls", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings#account");
  await page.getByRole("button", { name: /delete everything/i }).click();
  const dialog = page.getByRole("dialog", { name: /delete everything\?/i });
  await expect(dialog).toBeVisible();

  await page.route(
    (url) => url.hostname === "127.0.0.1" && url.port === "8281",
    () => new Promise<void>(() => undefined),
  );
  await dialog.getByRole("button", { name: /yes, delete it all/i }).click();

  await expect(dialog.getByRole("button", { name: /working/i })).toBeVisible();
  await expect(dialog.getByRole("alert").filter({ hasText: /timed out/i })).toBeVisible({
    timeout: 20_000,
  });
  await expect(dialog.getByRole("button", { name: /yes, delete it all/i })).toBeEnabled();
});

test("a different account cannot see another user's goals or calendar data", async ({ page }) => {
  // Signs in twice, and the login page is slow to start on a busy machine.
  test.slow();
  const firstUid = await signInAs(page, `owner-${Date.now()}@compass.test`);
  await seedPrivateGoalAndCalendar(page, firstUid, "First account");

  await page.goto("/settings#account");
  await page.getByRole("button", { name: /sign out/i }).click();
  await expect(page).toHaveURL(/\/login/);
  const secondUid = await signInAs(page, `new-owner-${Date.now()}@compass.test`);
  expect(secondUid).not.toBe(firstUid);

  await page.goto("/goals");
  // Shown only once this account's goals have loaded, and there are none.
  await expect(page.getByRole("region", { name: "What do you want to be true" })).toBeVisible();
  await expect(page.getByText("First account private goal")).toHaveCount(0);
  expect(await readFirestoreFields(page, `users/${secondUid}/goals/private-goal`)).toBeNull();
  expect(
    await readFirestoreFields(page, `users/${secondUid}/calendarItems/private-event`),
  ).toBeNull();
});

test("delete everything removes goals and calendar items too", async ({ page }) => {
  const uid = await signInAs(page, `delete-all-${Date.now()}@compass.test`);
  await seedPrivateGoalAndCalendar(page, uid, "Wipe test");

  await page.goto("/settings#account");
  await page.getByRole("button", { name: /delete everything/i }).click();
  const dialog = page.getByRole("dialog", { name: /delete everything\?/i });
  await dialog.getByRole("button", { name: /yes, delete it all/i }).click();
  await expect(page).toHaveURL(/\/login/);

  expect(await readFirestoreFields(page, `users/${uid}/goals/private-goal`)).toBeNull();
  expect(
    await readFirestoreFields(page, `users/${uid}/calendarItems/private-event`),
  ).toBeNull();
});
