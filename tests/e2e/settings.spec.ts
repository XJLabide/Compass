import { test, expect } from "@playwright/test";
import {
  clearEmulators,
  completeOnboarding,
  readFirestoreFields,
  signIn,
} from "./fixtures/auth";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
  await completeOnboarding(page);
});

test("one section shows at a time, and links open the right one", async ({ page }) => {
  await page.goto("/settings");
  const tab = (name: string) => page.getByRole("tab", { name });
  await expect(tab("Appearance")).toHaveAttribute("aria-selected", "true");
  for (const [hash, name, heading] of [
    ["appearance", "Appearance", "Appearance"],
    ["preferences", "Preferences", "Preferences"],
    ["targets", "Targets", "Targets"],
    ["schedule", "Schedule", "Your day"],
    ["integrations", "Integrations", "Google Calendar"],
    ["money", "Finances", "Expense categories"],
    ["account", "Account", "Account"],
  ]) {
    await page.evaluate((next) => (window.location.hash = next), hash);
    await expect(tab(name)).toHaveAttribute("aria-selected", "true");
    await expect(tab(name)).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("heading", { name: heading, level: 2 })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Targets" })).toHaveCount(0);

  await tab("Targets").click();
  await expect(page).toHaveURL(/\/settings#targets$/);
  await page.goto("/nutrition");
  await page.getByRole("link", { name: "Edit targets" }).first().click();
  await expect(tab("Targets")).toHaveAttribute("aria-selected", "true");
});

test("coming back from Google opens Integrations with the outcome", async ({ page }) => {
  await page.route("**/api/integrations/google-calendar/status", (route) =>
    route.fulfill({ json: { status: { status: "disconnected" } } }),
  );
  await page.goto("/settings?googleCalendar=error&message=access_denied");
  await expect(page.getByRole("tab", { name: "Integrations" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByText("Google Calendar didn't connect. Try again.")).toBeVisible();
  await expect(page).toHaveURL(/\/settings#integrations$/);
});

test("preferences, targets and times are saved", async ({ page }) => {
  const saved = async (field: string) =>
    (await readFirestoreFields(page, `users/${uid}/profile/profile`))?.[field];
  await page.goto("/settings#preferences");
  await page.getByRole("button", { name: "Metric (kg)" }).click();
  await expect.poll(async () => (await saved("unitSystem"))?.stringValue).toBe("metric");
  await page.getByLabel("Timezone").selectOption("Asia/Tokyo");
  await expect.poll(async () => (await saved("timezone"))?.stringValue).toBe("Asia/Tokyo");

  await page.getByRole("tab", { name: "Targets" }).click();
  const protein = page.getByLabel("Daily protein");
  await protein.fill("150");
  // Leaving the section saves what was typed.
  await page.getByRole("tab", { name: "Schedule" }).click();
  await expect.poll(async () => (await saved("proteinTargetG"))?.integerValue).toBe("150");
  await page.getByLabel(/^Wake time/).fill("06:30");
  await expect.poll(async () => (await saved("wakeTime"))?.stringValue).toBe("06:30");

  await page.getByRole("tab", { name: "Targets" }).click();
  await protein.fill("9000");
  await protein.press("Enter");
  await expect(page.getByText("Use a number from 0 to 500.")).toBeVisible();
  await expect(protein).toHaveValue("150");
});

test("an expense category can be added and removed", async ({ page }) => {
  await page.goto("/settings#money");
  await page.getByLabel("New category").fill("Coffee");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const list = page.getByRole("list", { name: "Your categories" });
  await expect(list).toContainText("Coffee");
  await page.getByLabel("New category").fill("food");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("That's already a built-in category.")).toBeVisible();
  await page.getByRole("button", { name: "Remove Coffee" }).click();
  await expect(list).toHaveCount(0);
});

test("integrations hub shows connected Google sync controls", async ({ page }) => {
  await page.route("**/api/integrations/google-calendar/status", (route) => {
    if (route.request().method() !== "GET") return route.continue();
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: {
          provider: "google_calendar",
          status: "connected",
          accountEmail: "test@example.com",
          selectedCalendarIds: ["primary"],
          lastSyncAt: { seconds: 1787983200 },
        },
      }),
    });
  });
  await page.route("**/api/integrations/google-calendar/calendars", (route) => {
    if (route.request().method() !== "GET") return route.continue();
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        calendars: [{ id: "primary", summary: "Personal", primary: true }],
      }),
    });
  });

  await page.goto("/settings#integrations");
  await expect(page.getByRole("region", { name: "Apple Health via Conduit" })).toBeVisible();
  await expect(page.getByText("Google Calendar").first()).toBeVisible();
  await expect(page.getByText("Strava")).toBeVisible();
  await expect(page.getByText("Canvas LMS")).toBeVisible();
  await expect(page.getByRole("button", { name: /sync now/i })).toBeVisible();
  await expect(page.getByText("test@example.com")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Personal" })).toBeChecked();
});

test("appearance choices saved before Density was removed are kept", async ({ page }) => {
  await page.evaluate(() =>
    localStorage.setItem(
      "compass.appearance.v1",
      JSON.stringify({ accent: "lime", density: "compact", motion: "reduced" }),
    ),
  );
  await page.goto("/settings#appearance");
  await expect(page.getByRole("button", { name: "Lime accent" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Reduced" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Density")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-ui-motion", "reduced");
});
