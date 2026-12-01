import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  clearEmulators,
  ensureTestUser,
  readFirestoreFields,
  signInWithoutOnboarding,
} from "./fixtures/auth";

const PROJECT_ID = "demo-compass-e2e";
const OWNER_TOKEN_HEADER = { Authorization: "Bearer owner" };
const TEST_PASSWORD = "test-password-123";

test.beforeEach(async () => {
  await clearEmulators();
});

async function finishTargetSetup(page: Page, wizard: Locator) {
  await wizard.getByRole("button", { name: /build muscle/i }).click();
  await wizard.getByRole("button", { name: /steady gain/i }).click();
  await wizard.getByRole("button", { name: /^next$/i }).click();

  await expect(wizard.getByText(/step 4 of 6/i)).toBeVisible();
  await wizard.getByLabel(/^age/i).fill("30");
  await wizard.getByRole("button", { name: /^male$/i }).click();
  await wizard.getByLabel(/^height/i).fill("180");
  await wizard.getByLabel(/^current weight/i).fill("80");
  await wizard.getByRole("button", { name: /^next$/i }).click();

  await expect(wizard.getByText(/step 5 of 6/i)).toBeVisible();
  await wizard.getByRole("button", { name: /^active\b/i }).click();
  await wizard.getByRole("button", { name: /^next$/i }).click();

  await expect(wizard.getByText(/step 6 of 6/i)).toBeVisible();
  await expect(wizard.getByLabel(/daily calories/i)).toHaveValue("3440");
  await expect(wizard.getByLabel(/daily protein/i)).toHaveValue("128");
  await expect(wizard.getByLabel(/daily carbohydrates/i)).toHaveValue("516");
  await expect(wizard.getByLabel(/daily fat/i)).toHaveValue("96");

  await wizard.getByLabel(/daily calories/i).fill("3500");
  await wizard.getByLabel(/daily calories/i).press("Tab");
  await wizard.getByRole("button", { name: /start today/i }).click();
}

test("new profile completes required Nutrition target setup and saves editable targets", async ({
  page,
}) => {
  const uid = await signInWithoutOnboarding(
    page,
    `nutrition-first-run-${Date.now()}@compass.test`,
  );
  const wizard = page.getByRole("dialog", { name: /welcome to compass|nutrition setup/i });

  await expect(wizard).toBeVisible({ timeout: 10_000 });
  await expect(wizard.getByText(/step 1 of 6/i)).toBeVisible();
  await expect(wizard.getByRole("button", { name: /skip/i })).toHaveCount(0);

  await wizard.getByRole("button", { name: /metric/i }).click();
  await wizard.getByRole("button", { name: /^next$/i }).click();
  await expect(wizard.getByText(/step 2 of 6/i)).toBeVisible();
  await wizard.getByRole("button", { name: /^next$/i }).click();
  await expect(wizard.getByText(/step 3 of 6/i)).toBeVisible();

  await finishTargetSetup(page, wizard);
  await expect(wizard).not.toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/nutrition$/);

  await expect
    .poll(async () => {
      const savedProfile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
      return savedProfile?.nutritionSetupComplete?.booleanValue;
    })
    .toBe(true);
  const profile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
  expect(profile?.onboarded?.booleanValue).toBe(true);
  expect(profile?.nutritionSetupComplete?.booleanValue).toBe(true);
  expect(profile?.activeDayDate?.stringValue).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(profile?.calorieTargetKcal?.integerValue).toBe("3500");
  expect(profile?.proteinTargetG?.integerValue).toBe("128");
  expect(profile?.carbTargetG?.integerValue).toBe("516");
  expect(profile?.fatTargetG?.integerValue).toBe("96");
  const savedTargetProfile = profile?.nutritionTargetProfile as unknown as
    | { mapValue?: { fields?: Record<string, Record<string, unknown>> } }
    | undefined;
  expect(savedTargetProfile?.mapValue?.fields).toMatchObject({
    method: { stringValue: "nasem_eer_2023" },
    goal: { stringValue: "build_muscle" },
    approach: { stringValue: "steady_gain" },
    ageYears: { integerValue: "30" },
    sexForEquation: { stringValue: "male" },
    heightCm: { integerValue: "180" },
    currentWeightKg: { integerValue: "80" },
    activityLevel: { stringValue: "active" },
  });
});

test("existing profiles without Nutrition inputs continue at target setup", async ({ page }) => {
  const email = `nutrition-existing-${Date.now()}@compass.test`;
  const uid = await ensureTestUser(email, TEST_PASSWORD);
  const profileUrl =
    `http://127.0.0.1:8281/v1/projects/${PROJECT_ID}/databases/p-tracker/documents/` +
    `users/${uid}/profile/profile`;
  const now = new Date().toISOString();
  const seeded = await page.request.patch(profileUrl, {
    headers: { "Content-Type": "application/json", ...OWNER_TOKEN_HEADER },
    data: {
      fields: {
        displayName: { stringValue: "Existing Owner" },
        unitSystem: { stringValue: "metric" },
        proteinTargetG: { integerValue: "0" },
        weeklyGainLb: { doubleValue: 0 },
        timezone: { stringValue: "Asia/Manila" },
        currency: { stringValue: "PHP" },
        onboarded: { booleanValue: true },
        createdAt: { timestampValue: now },
        updatedAt: { timestampValue: now },
      },
    },
  });
  expect(seeded.ok()).toBeTruthy();

  await page.goto("/login");
  await page.getByPlaceholder(/you@example/i).fill(email);
  await page.getByPlaceholder(/•+/).fill(TEST_PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), {
    timeout: 15_000,
  });

  const wizard = page.getByRole("dialog", { name: /welcome to compass|nutrition setup/i });
  await expect(wizard).toBeVisible({ timeout: 10_000 });
  await expect(wizard.getByText(/step 3 of 6/i)).toBeVisible();
  await expect(wizard.getByRole("heading", { name: /your nutrition goal/i })).toBeVisible();

  await finishTargetSetup(page, wizard);
  await expect(wizard).not.toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/nutrition$/);

  const profile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
  expect(profile?.nutritionSetupComplete?.booleanValue).toBe(true);
  expect(profile?.activeDayDate?.stringValue).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(profile?.calorieTargetKcal?.integerValue).toBe("3500");
});

test("people under 19 complete setup with manually supplied targets", async ({ page }) => {
  const email = `nutrition-manual-${Date.now()}@compass.test`;
  const uid = await ensureTestUser(email, TEST_PASSWORD);
  const profileUrl =
    `http://127.0.0.1:8281/v1/projects/${PROJECT_ID}/databases/p-tracker/documents/` +
    `users/${uid}/profile/profile`;
  const now = new Date().toISOString();
  const seeded = await page.request.patch(profileUrl, {
    headers: { "Content-Type": "application/json", ...OWNER_TOKEN_HEADER },
    data: {
      fields: {
        displayName: { stringValue: "Young Owner" },
        unitSystem: { stringValue: "metric" },
        proteinTargetG: { integerValue: "0" },
        weeklyGainLb: { doubleValue: 0 },
        timezone: { stringValue: "Asia/Manila" },
        currency: { stringValue: "PHP" },
        onboarded: { booleanValue: true },
        createdAt: { timestampValue: now },
        updatedAt: { timestampValue: now },
      },
    },
  });
  expect(seeded.ok()).toBeTruthy();

  await page.goto("/login");
  await page.getByPlaceholder(/you@example/i).fill(email);
  await page.getByPlaceholder(/•+/).fill(TEST_PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), {
    timeout: 15_000,
  });

  const wizard = page.getByRole("dialog", { name: /nutrition setup/i });
  await expect(wizard).toBeVisible({ timeout: 10_000 });
  await expect(wizard.getByText(/step 3 of 6/i)).toBeVisible();
  await wizard.getByRole("button", { name: /maintain weight/i }).click();
  await wizard
    .getByRole("button", { name: /^maintain keep daily calories/i })
    .click();
  await wizard.getByRole("button", { name: /^next$/i }).click();

  await wizard.getByLabel(/^age/i).fill("18");
  await expect(
    wizard.getByText(/automatic targets use adult equations from age 19/i),
  ).toBeVisible();
  await wizard.getByRole("button", { name: /^next$/i }).click();

  await wizard.getByLabel(/daily calories/i).fill("2200");
  await wizard.getByLabel(/daily calories/i).press("Tab");
  await wizard.getByLabel(/daily protein/i).fill("130");
  await wizard.getByLabel(/daily protein/i).press("Tab");
  await wizard.getByLabel(/daily carbohydrates/i).fill("260");
  await wizard.getByLabel(/daily carbohydrates/i).press("Tab");
  await wizard.getByLabel(/daily fat/i).fill("70");
  await wizard.getByLabel(/daily fat/i).press("Tab");
  await wizard.getByRole("button", { name: /^next$/i }).click();
  await expect(wizard.getByText(/these are the targets you entered/i)).toBeVisible();
  await wizard.getByRole("button", { name: /start today/i }).click();
  await expect(wizard).not.toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/nutrition$/);

  await expect
    .poll(async () => {
      const savedProfile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
      return savedProfile?.nutritionSetupComplete?.booleanValue;
    })
    .toBe(true);
  const profile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
  const savedTargetProfile = profile?.nutritionTargetProfile as unknown as
    | { mapValue?: { fields?: Record<string, Record<string, unknown>> } }
    | undefined;
  expect(profile).toMatchObject({
    nutritionSetupComplete: { booleanValue: true },
    activeDayDate: { stringValue: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    calorieTargetKcal: { integerValue: "2200" },
  });
  expect(savedTargetProfile?.mapValue?.fields?.method?.stringValue).toBe("manual");
  expect(savedTargetProfile?.mapValue?.fields?.sexForEquation).toBeUndefined();
});
