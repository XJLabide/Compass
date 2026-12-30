import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  clearEmulators,
  ensureTestUser,
  readFirestoreFields,
  seedUserDocument,
  signInWithoutOnboarding,
} from "./fixtures/auth";

const PROJECT_ID = "demo-compass-e2e";
const OWNER_TOKEN_HEADER = { Authorization: "Bearer owner" };
const TEST_PASSWORD = "test-password-123";

test.beforeEach(async () => {
  await clearEmulators();
});

async function finishTargetSetup(wizard: Locator) {
  await enterAdultTargetInputs(wizard, {
    goal: /^build muscle\b/i,
    approach: /^steady gain\b/i,
    age: "30",
    heightCm: "180",
    weightKg: "80",
    activity: /^active\b/i,
  });
  await expect(wizard.getByLabel(/daily calories/i)).toHaveValue("3035");
  await expect(wizard.getByLabel(/daily protein/i)).toHaveValue("128");
  await expect(wizard.getByLabel(/daily carbs/i)).toHaveValue("441");
  await expect(wizard.getByLabel(/daily fat/i)).toHaveValue("84");

  await wizard.getByLabel(/daily calories/i).fill("3500");
  await wizard.getByLabel(/daily calories/i).press("Tab");
  await expect(wizard.getByRole("button", { name: /finish setup/i })).toBeEnabled();
  await wizard.getByRole("button", { name: /finish setup/i }).click();
}

async function startFreshWizard(page: Page, email: string) {
  const uid = await signInWithoutOnboarding(page, email);
  const wizard = page.getByRole("dialog", { name: /your compass setup|nutrition setup/i });
  await expect(wizard).toBeVisible({ timeout: 10_000 });
  await wizard.getByRole("button", { name: /metric/i }).click();
  await wizard.getByRole("button", { name: /^next$/i }).click();
  await expect(wizard.getByText(/step 2 of 6/i)).toBeVisible();
  await wizard.getByRole("button", { name: /^next$/i }).click();
  await expect(wizard.getByText(/step 3 of 6/i)).toBeVisible();
  return { uid, wizard };
}

async function enterAdultTargetInputs(
  wizard: Locator,
  options: {
    goal: RegExp;
    approach: RegExp;
    age: string;
    heightCm: string;
    weightKg: string;
    activity: RegExp;
    afterMeasurements?: (wizard: Locator) => Promise<void>;
  },
) {
  await wizard.getByRole("button", { name: options.goal }).click();
  await wizard.getByRole("button", { name: options.approach }).click();
  await wizard.getByRole("button", { name: /^next$/i }).click();

  await expect(wizard.getByText(/step 4 of 6/i)).toBeVisible();
  await wizard.getByLabel(/^age/i).fill(options.age);
  await wizard.getByRole("button", { name: /^male$/i }).click();
  await wizard.getByRole("spinbutton", { name: /^height cm$/i }).fill(options.heightCm);
  await wizard.getByRole("spinbutton", { name: /^current weight kg$/i }).fill(options.weightKg);
  await options.afterMeasurements?.(wizard);
  await wizard.getByRole("button", { name: /^next$/i }).click();

  await expect(wizard.getByText(/step 5 of 6/i)).toBeVisible();
  await wizard.getByRole("button", { name: options.activity }).click();
  await wizard.getByRole("button", { name: /^next$/i }).click();
  await expect(wizard.getByText(/step 6 of 6/i)).toBeVisible();
}

test("new profile completes required Nutrition target setup and saves editable targets", async ({
  page,
}) => {
  const uid = await signInWithoutOnboarding(
    page,
    `nutrition-first-run-${Date.now()}@compass.test`,
  );
  const wizard = page.getByRole("dialog", { name: /your compass setup|nutrition setup/i });

  await expect(wizard).toBeVisible({ timeout: 10_000 });
  await expect(wizard.getByText(/step 1 of 6/i)).toBeVisible();
  await expect(wizard.getByRole("button", { name: /skip/i })).toHaveCount(0);

  await wizard.getByRole("button", { name: /metric/i }).click();
  await wizard.getByRole("button", { name: /^next$/i }).click();
  await expect(wizard.getByText(/step 2 of 6/i)).toBeVisible();
  await wizard.getByRole("button", { name: /^next$/i }).click();
  await expect(wizard.getByText(/step 3 of 6/i)).toBeVisible();

  await finishTargetSetup(wizard);
  await expect(wizard).not.toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/today$/);

  await expect
    .poll(async () => {
      const savedProfile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
      return savedProfile?.nutritionSetupComplete?.booleanValue;
    })
    .toBe(true);
  const profile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
  expect(profile?.onboarded?.booleanValue).toBe(true);
  expect(profile?.nutritionSetupComplete?.booleanValue).toBe(true);
  expect(profile?.activeDayDate).toBeUndefined(); // Only Today starts a day.
  expect(profile?.calorieTargetKcal?.integerValue).toBe("3500");
  expect(profile?.proteinTargetG?.integerValue).toBe("128");
  expect(profile?.carbTargetG?.integerValue).toBe("441");
  expect(profile?.fatTargetG?.integerValue).toBe("84");
  const savedTargetProfile = profile?.nutritionTargetProfile as unknown as
    | { mapValue?: { fields?: Record<string, Record<string, unknown>> } }
    | undefined;
  expect(savedTargetProfile?.mapValue?.fields).toMatchObject({
    method: { stringValue: "mifflin_st_jeor_1990" },
    goal: { stringValue: "build_muscle" },
    approach: { stringValue: "steady_gain" },
    ageYears: { integerValue: "30" },
    sexForEquation: { stringValue: "male" },
    heightCm: { integerValue: "180" },
    currentWeightKg: { integerValue: "80" },
    activityLevel: { stringValue: "active" },
  });
});

test("converts height and weight independently and enables fat-loss targets", async ({ page }) => {
  const { uid, wizard } = await startFreshWizard(
    page,
    `nutrition-units-${Date.now()}@compass.test`,
  );
  await enterAdultTargetInputs(wizard, {
    goal: /^lose fat(?! \+)/i,
    approach: /balanced deficit/i,
    age: "23",
    heightCm: "165.1",
    weightKg: "75",
    activity: /^lightly active\b/i,
    afterMeasurements: async (measurementWizard) => {
      await measurementWizard.getByRole("button", { name: /^ft \+ in$/i }).click();
      await expect(measurementWizard.getByRole("spinbutton", { name: /^height, feet$/i })).toHaveValue("5");
      await expect(measurementWizard.getByRole("spinbutton", { name: /^inches$/i })).toHaveValue("5");
      await measurementWizard.getByRole("button", { name: /^lb$/i }).click();
      await expect(measurementWizard.getByRole("spinbutton", { name: /^current weight lb$/i })).toHaveValue("165.3");
      await measurementWizard.getByRole("button", { name: /^cm$/i }).click();
      await expect(measurementWizard.getByRole("spinbutton", { name: /^height cm$/i })).toHaveValue("165.1");
      await measurementWizard.getByRole("button", { name: /^kg$/i }).click();
      await expect(measurementWizard.getByRole("spinbutton", { name: /^current weight kg$/i })).toHaveValue("75");
    },
  });

  const summary = (label: string) =>
    wizard.getByRole("listitem").filter({ hasText: label });
  await expect(summary("At rest you burn about")).toContainText("1,672 kcal");
  await expect(summary("Your activity")).toContainText("Lightly active");
  await expect(summary("To stay the same weight")).toContainText("2,299 kcal");
  await expect(wizard.getByText(/height 165\.1 cm,\s+and weight 75 kg/i)).toBeVisible();
  await expect(wizard.getByLabel(/daily calories/i)).toHaveValue("2069");
  await expect(wizard.getByLabel(/daily protein/i)).toHaveValue("135");
  await expect(wizard.getByLabel(/daily carbs/i)).toHaveValue("253");
  await expect(wizard.getByRole("button", { name: /finish setup/i })).toBeEnabled();
  await wizard.getByRole("button", { name: /finish setup/i }).click();
  await expect(wizard).not.toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/today$/);

  // Setup closes once the profile is on the device, before the server has it.
  await expect
    .poll(async () => {
      const saved = await readFirestoreFields(page, `users/${uid}/profile/profile`);
      return saved?.nutritionSetupComplete?.booleanValue;
    })
    .toBe(true);
  const profile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
  const savedTargetProfile = profile?.nutritionTargetProfile as unknown as
    | { mapValue?: { fields?: Record<string, Record<string, unknown>> } }
    | undefined;
  expect(profile?.calorieTargetKcal?.integerValue).toBe("2069");
  expect(savedTargetProfile?.mapValue?.fields).toMatchObject({
    method: { stringValue: "mifflin_st_jeor_1990" },
    heightUnit: { stringValue: "cm" },
    weightUnit: { stringValue: "kg" },
    heightCm: { doubleValue: 165.1 },
    currentWeightKg: { integerValue: "75" },
  });
});

test("maintenance targets can also finish setup", async ({ page }) => {
  const { wizard } = await startFreshWizard(
    page,
    `nutrition-maintenance-${Date.now()}@compass.test`,
  );
  await enterAdultTargetInputs(wizard, {
    goal: /^maintain weight\b/i,
    approach: /^maintain keep daily calories/i,
    age: "30",
    heightCm: "180",
    weightKg: "80",
    activity: /^active\b/i,
  });

  await expect(wizard.getByLabel(/daily calories/i)).toHaveValue("2759");
  await expect(wizard.getByRole("button", { name: /finish setup/i })).toBeEnabled();
  await wizard.getByRole("button", { name: /finish setup/i }).click();
  await expect(wizard).not.toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/today$/);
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
  // Existing accounts are asked only when they open Nutrition.
  await page.goto("/nutrition");

  const wizard = page.getByRole("dialog", { name: /nutrition setup/i });
  await expect(wizard).toBeVisible({ timeout: 10_000 });
  await expect(wizard.getByText(/step 3 of 6/i)).toBeVisible();
  await expect(wizard.getByRole("heading", { name: "What do you want to work toward?" })).toBeVisible();

  await finishTargetSetup(wizard);
  await expect(wizard).not.toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/nutrition$/);

  const profile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
  expect(profile?.nutritionSetupComplete?.booleanValue).toBe(true);
  expect(profile?.activeDayDate).toBeUndefined(); // Only Today starts a day.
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
  // Existing accounts are asked only when they open Nutrition.
  await page.goto("/nutrition");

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
    wizard.getByText(/can estimate targets from age 19/i),
  ).toBeVisible();
  await wizard.getByRole("button", { name: /^next$/i }).click();

  await wizard.getByLabel(/daily calories/i).fill("2200");
  await wizard.getByLabel(/daily calories/i).press("Tab");
  await wizard.getByLabel(/daily protein/i).fill("130");
  await wizard.getByLabel(/daily protein/i).press("Tab");
  await wizard.getByLabel(/daily carbs/i).fill("260");
  await wizard.getByLabel(/daily carbs/i).press("Tab");
  await wizard.getByLabel(/daily fat/i).fill("70");
  await wizard.getByLabel(/daily fat/i).press("Tab");
  await wizard.getByRole("button", { name: /^next$/i }).click();
  await expect(wizard.getByText(/these are the targets you entered/i)).toBeVisible();
  await wizard.getByRole("button", { name: /finish setup/i }).click();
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
    calorieTargetKcal: { integerValue: "2200" },
  });
  expect(savedTargetProfile?.mapValue?.fields?.method?.stringValue).toBe("manual");
  expect(savedTargetProfile?.mapValue?.fields?.sexForEquation).toBeUndefined();
});

test("an existing account can leave setup for later, and keeps its open day", async ({ page }) => {
  const email = `nutrition-later-${Date.now()}@compass.test`;
  const uid = await ensureTestUser(email, TEST_PASSWORD);
  await seedUserDocument(uid, "profile/profile", {
    displayName: "Existing Owner",
    unitSystem: "metric",
    proteinTargetG: 0,
    weeklyGainLb: 0,
    timezone: "UTC",
    currency: "PHP",
    onboarded: true,
    activeDayDate: "2026-01-05",
  });
  await page.goto("/login");
  await page.getByPlaceholder(/you@example/i).fill(email);
  await page.getByPlaceholder(/•+/).fill(TEST_PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 15_000 });

  await page.goto("/nutrition");
  const wizard = page.getByRole("dialog", { name: /nutrition setup/i });
  await wizard.getByRole("button", { name: "Not now" }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/today$/);
  await expect(wizard).toHaveCount(0);

  await page.goto("/nutrition");
  await finishTargetSetup(wizard);
  await expect(wizard).not.toBeVisible({ timeout: 10_000 });
  await expect
    .poll(async () => {
      const profile = await readFirestoreFields(page, `users/${uid}/profile/profile`);
      return [profile?.nutritionSetupComplete?.booleanValue, profile?.activeDayDate?.stringValue];
    })
    .toEqual([true, "2026-01-05"]);
});
