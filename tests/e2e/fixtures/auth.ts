import { expect, type Page } from "@playwright/test";

/**
 * Test-only credentials. The Auth emulator accepts any password and silently
 * creates the user on first sign-in.
 */
export const TEST_EMAIL = "test@compass.test";
export const TEST_PASSWORD = "test-password-123";

const PROJECT_ID = "demo-compass-e2e";
const OWNER_TOKEN_HEADER = { Authorization: "Bearer owner" };

export async function readFirestoreFields(
  page: Page,
  documentPath: string,
): Promise<Record<string, Record<string, unknown>> | null> {
  const url =
    `http://127.0.0.1:8281/v1/projects/${PROJECT_ID}/databases/p-tracker/documents/` +
    documentPath;
  const response = await page.request.get(url, {
    headers: OWNER_TOKEN_HEADER,
  });
  if (response.status() === 404) return null;
  if (!response.ok()) {
    throw new Error(
      `Firestore document read failed (${response.status()}): ${await response.text()}`,
    );
  }
  const document = (await response.json()) as {
    fields?: Record<string, Record<string, unknown>>;
  };
  return document.fields ?? {};
}

/**
 * Wipe all auth users + firestore docs between tests. The emulator exposes
 * REST endpoints under the standard ports for this.
 */
export async function clearEmulators(): Promise<void> {
  await Promise.all([
    fetch(
      `http://127.0.0.1:9299/emulator/v1/projects/${PROJECT_ID}/accounts`,
      { method: "DELETE" },
    ),
    fetch(
      `http://127.0.0.1:8281/emulator/v1/projects/${PROJECT_ID}/databases/p-tracker/documents`,
      { method: "DELETE" },
    ),
  ]);
}

/**
 * Drive the email/password sign-in form. The Auth emulator auto-creates the
 * account if it doesn't exist when using REST signUp, but the SDK's
 * signInWithEmailAndPassword will fail if the user doesn't exist — so we
 * sign them up via REST first, then sign in via the UI.
 */
export async function ensureTestUser(
  email = TEST_EMAIL,
  password = TEST_PASSWORD,
): Promise<string> {
  // signUp is idempotent on the emulator: if the user exists, it returns 400
  // EMAIL_EXISTS which we work around by signing in instead. Returns the localId
  // (uid) so callers can seed Firestore for that user.
  const signUpRes = await fetch(
    `http://127.0.0.1:9299/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test-api-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        returnSecureToken: true,
      }),
    },
  );
  if (signUpRes.ok) {
    const data = (await signUpRes.json()) as { localId: string };
    return data.localId;
  }
  // EMAIL_EXISTS — sign in instead to grab the uid.
  const signInRes = await fetch(
    `http://127.0.0.1:9299/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=test-api-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        returnSecureToken: true,
      }),
    },
  );
  const data = (await signInRes.json()) as { localId: string };
  return data.localId;
}

/**
 * Pre-seed an onboarded profile directly on the Firestore emulator. Skips the
 * OnboardingWizard for tests that don't care about it.
 *
 * Uses the emulator's REST API to write the user's profile/profile doc with
 * `onboarded: true` and sensible defaults. After this, signIn() lands in an
 * app shell where the wizard is hidden.
 */
/**
 * Pre-seed an onboarded profile on the Firestore emulator. Uses the emulator's
 * `Bearer owner` bypass header so we don't need to wire auth into the test
 * setup. Direct REST writes to the `p-tracker` database (the same DB the app
 * connects to).
 *
 * Field shape follows google.firestore.v1.Document — emulator parses the
 * `fields` map and applies the values as-is, no rule enforcement.
 */
export async function seedOnboardedProfile(uid: string): Promise<void> {
  const url = `http://127.0.0.1:8281/v1/projects/${PROJECT_ID}/databases/p-tracker/documents/users/${uid}/profile/profile`;
  const now = new Date().toISOString();
  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer owner",
    },
    body: JSON.stringify({
      fields: {
        displayName: { stringValue: "Test User" },
        unitSystem: { stringValue: "imperial" },
        proteinTargetG: { integerValue: "180" },
        weeklyGainLb: { doubleValue: 0.5 },
        timezone: { stringValue: "UTC" },
        currency: { stringValue: "USD" },
        activeDayDate: { stringValue: now.slice(0, 10) },
        onboarded: { booleanValue: true },
        nutritionSetupComplete: { booleanValue: true },
        createdAt: { timestampValue: now },
        updatedAt: { timestampValue: now },
      },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`seedOnboardedProfile failed (${res.status}): ${body}`);
  }
  // Read it back so we know the doc is queryable.
  const verify = await fetch(url, {
    headers: { Authorization: "Bearer owner" },
  });
  if (!verify.ok) {
    throw new Error(
      `seedOnboardedProfile readback failed (${verify.status}): ${await verify.text()}`,
    );
  }
  const verified = (await verify.json()) as { fields?: Record<string, unknown> };
  if (!verified.fields?.onboarded) {
    throw new Error(
      `seedOnboardedProfile readback missing onboarded field: ${JSON.stringify(verified)}`,
    );
  }
}

/**
 * Sign in a test user and pre-seed an onboarded profile so the wizard never
 * shows. The vast majority of tests don't care about the onboarding flow —
 * keep `signInWithoutOnboarding` for the few that do.
 */
export async function signIn(page: Page): Promise<string> {
  const uid = await ensureTestUser();
  await seedOnboardedProfile(uid);
  await page.goto("/login");
  await page.getByPlaceholder(/you@example/i).fill(TEST_EMAIL);
  await page.getByPlaceholder(/•+/).fill(TEST_PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), {
    timeout: 15_000,
  });
  // Make sure the OnboardingWizard never flashes — if it does, the page
  // would layout-shift mid-test and clicks become unstable.
  await expect(page.getByText(/welcome to compass/i)).not.toBeVisible({
    timeout: 5_000,
  });
  return uid;
}

export async function signInAs(
  page: Page,
  email: string,
  password = TEST_PASSWORD,
): Promise<string> {
  const uid = await ensureTestUser(email, password);
  await seedOnboardedProfile(uid);
  await page.goto("/login");
  await page.getByPlaceholder(/you@example/i).fill(email);
  await page.getByPlaceholder(/•+/).fill(password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), {
    timeout: 15_000,
  });
  await expect(page.getByText(/welcome to compass/i)).not.toBeVisible({
    timeout: 5_000,
  });
  return uid;
}

/** End the day that `signIn` starts, for tests that need no day in progress. */
export async function clearActiveDay(uid: string): Promise<void> {
  const url = `http://127.0.0.1:8281/v1/projects/${PROJECT_ID}/databases/p-tracker/documents/users/${uid}/profile/profile?updateMask.fieldPaths=activeDayDate`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer owner",
    },
    body: JSON.stringify({ fields: {} }),
  });
  if (!res.ok) throw new Error(`clearActiveDay failed (${res.status}): ${await res.text()}`);
}

/** Sign in without seeding a profile — for tests that exercise the wizard itself. */
export async function signInWithoutOnboarding(
  page: Page,
  email = TEST_EMAIL,
): Promise<string> {
  const uid = await ensureTestUser(email);
  await page.goto("/login");
  await page.getByPlaceholder(/you@example/i).fill(email);
  await page.getByPlaceholder(/•+/).fill(TEST_PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), {
    timeout: 15_000,
  });
  return uid;
}

/**
 * Finish the onboarding wizard with defaults. Use in tests where we need a
 * seeded profile so the dashboard renders against real data.
 *
 * Walks the six steps using the visible "Step N of 6" text as a sync barrier
 * between clicks — Playwright otherwise races React's re-render and ends up
 * clicking the same Step 1 Next button repeatedly.
 */
export async function completeOnboarding(
  page: Page,
  options: { requireWizard?: boolean; currency?: string } = {},
): Promise<void> {
  const wizard = page.getByRole("dialog", { name: /your compass setup|nutrition setup/i });
  if (!options.requireWizard && !(await wizard.count())) return;
  await expect(wizard).toBeVisible({ timeout: 10_000 });

  for (let step = 1; step <= 5; step++) {
    await expect(page.getByText(new RegExp(`step ${step} of 6`, "i"))).toBeVisible();
    if (step === 1) {
      await page.getByRole("button", { name: /metric/i }).click();
    }
    if (step === 2 && options.currency) {
      await page.getByLabel(/reporting currency/i).selectOption(options.currency);
    }
    if (step === 3) {
      await page.getByRole("button", { name: /^build muscle\b/i }).click();
      await page.getByRole("button", { name: /steady gain/i }).click();
    }
    if (step === 4) {
      await page.getByLabel(/^age/i).fill("30");
      await page.getByRole("button", { name: /^male$/i }).click();
      await page.getByRole("spinbutton", { name: /^height cm$/i }).fill("180");
      await page.getByRole("spinbutton", { name: /^current weight kg$/i }).fill("80");
    }
    if (step === 5) {
      await page.getByRole("button", { name: /^active\b/i }).click();
    }
    await page.getByRole("button", { name: /^next$/i }).click();
  }
  await expect(page.getByText(/step 6 of 6/i)).toBeVisible();
  await page.getByRole("button", { name: /finish setup/i }).click();
  await expect(wizard).not.toBeVisible({ timeout: 10_000 });
}

type Seed = string | number | boolean | Date | Seed[] | { [field: string]: Seed };

function toFirestoreValue(seed: Seed): Record<string, unknown> {
  if (typeof seed === "string") return { stringValue: seed };
  if (typeof seed === "boolean") return { booleanValue: seed };
  if (typeof seed === "number") {
    return Number.isInteger(seed) ? { integerValue: String(seed) } : { doubleValue: seed };
  }
  if (seed instanceof Date) return { timestampValue: seed.toISOString() };
  if (Array.isArray(seed)) return { arrayValue: { values: seed.map(toFirestoreValue) } };
  const fields = Object.entries(seed).map(([key, value]) => [key, toFirestoreValue(value)]);
  return { mapValue: { fields: Object.fromEntries(fields) } };
}

/** Write a user's document past the rules, with its created and updated times. */
export async function seedUserDocument(
  uid: string,
  path: string,
  seed: { [field: string]: Seed },
): Promise<void> {
  const now = new Date();
  const { mapValue } = toFirestoreValue({ createdAt: now, updatedAt: now, ...seed }) as {
    mapValue: { fields: Record<string, unknown> };
  };
  const res = await fetch(
    `http://127.0.0.1:8281/v1/projects/${PROJECT_ID}/databases/p-tracker/documents/users/${uid}/${path}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
      body: JSON.stringify({ fields: mapValue.fields }),
    },
  );
  if (!res.ok) throw new Error(`Seeding ${path} failed (${res.status}): ${await res.text()}`);
}
