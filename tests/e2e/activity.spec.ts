import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, readFirestoreFields, seedUserDocument, signIn } from "./fixtures/auth";
import { seedWorkout } from "./fixtures/fitness";
import { daysAgo } from "./fixtures/home";

const UUID = "0f6b1b0e-3c1d-4f7a-9a51-2b7c5f0d9e11";
let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

const seed = (id: string, fields: Parameters<typeof seedUserDocument>[2]) =>
  seedUserDocument(uid, `sessions/${id}`, {
    localDate: daysAgo(1),
    date: new Date(),
    status: "completed",
    source: "compass",
    sets: [],
    ...fields,
  });

const WATCH_RUN = {
  source: "apple_health",
  healthKitWorkoutUUID: UUID,
  healthKitSourceName: "Workout",
  name: "Morning run",
  activityType: "running",
  distanceKm: 5.02,
  durationMin: 31, // The import rounds this, and keeps the exact seconds.
  durationSeconds: 1885,
  paceMinPerKm: 6.26,
  averageHeartRateBpm: 143,
};

async function saved(page: Page, id: string, ...names: string[]) {
  const fields = (await readFirestoreFields(page, `users/${uid}/sessions/${id}`)) as unknown as
    | Record<string, Record<string, unknown>>
    | undefined;
  return names.map((name) => {
    const field = fields?.[name];
    if (!field) return undefined;
    const [kind, value] = Object.entries(field)[0];
    return kind === "integerValue" || kind === "doubleValue" ? Number(value) : value;
  });
}

const open = async (page: Page, id: string) => {
  await page.goto(`/fitness/activity/${id}`);
  await page.getByRole("button", { name: "Edit details" }).click({ timeout: 20_000 });
  return page.getByRole("dialog", { name: "Edit details" });
};

test("an edit leaves the watch's exact time and pace alone", async ({ page }) => {
  await seed("run", {
    ...WATCH_RUN,
    runSplits: [{ index: 1, durationSeconds: 359.6 }],
  });
  const dialog = await open(page, "run");
  await dialog.getByLabel("Notes, optional").fill("Windy");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByRole("heading", { name: "5.02 km" })).toBeVisible();
  await expect(page.getByText("31 min, 6:16 /km")).toBeVisible();
  await expect(page.getByRole("region", { name: "Notes" })).toContainText("Windy");
  await expect(page.getByRole("region", { name: "Laps" })).toContainText("6:00");
  await expect
    .poll(() => saved(page, "run", "notes", "durationSeconds", "paceMinPerKm", "averageHeartRateBpm"))
    .toEqual(["Windy", 1885, 6.26, 143]);
  expect(await saved(page, "run", "healthKitNameOverride", "healthKitDateOverride")).toEqual([
    undefined,
    undefined,
  ]);

  // A new time brings a new pace, and a new name is kept over the watch's.
  await page.getByRole("button", { name: "Edit details" }).click();
  await dialog.getByLabel("Duration").fill("30.12");
  await dialog.getByLabel("Name").fill("River run");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "River run" })).toBeVisible();
  await expect
    .poll(() => saved(page, "run", "durationSeconds", "paceMinPerKm", "healthKitNameOverride"))
    .toEqual([30.12 * 60, 6, true]);
});

test("a run with only a distance can be edited", async ({ page }) => {
  await seed("run", { name: "Easy Run", activityType: "running", distanceKm: 4 });
  const dialog = await open(page, "run");
  await dialog.getByLabel("Average").fill("300");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("from 30 to 250");
  await dialog.getByLabel("Average").fill("150");
  await dialog.getByLabel("Peak").fill("140");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("must go up in that order");
  await dialog.getByLabel("Peak").fill("170");
  await dialog.getByLabel("Distance").fill("4.5");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "4.5 km" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Effort" })).toContainText("150 bpm");
});

test("a match shows its result, which can change", async ({ page }) => {
  await seed("game", {
    name: "Badminton",
    sportName: "Badminton",
    activityType: "sports",
    gameType: "match",
    matchOutcome: "loss",
    score: "18-21",
    opponent: "Downtown Squad",
    intensity: "high",
    durationMin: 60,
  });
  const dialog = await open(page, "game");
  await dialog.getByRole("button", { name: "Win" }).click();
  await dialog.getByLabel("Score").fill("21-18");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByRole("heading", { name: "Won 21-18, against Downtown Squad" }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Effort" })).toContainText("High");
  await expect
    .poll(() => saved(page, "game", "matchOutcome", "gameType", "opponent"))
    .toEqual(["win", "match", "Downtown Squad"]);
});

test("the date can move to today, until 48 hours have passed", async ({ page }) => {
  await seed("run", { ...WATCH_RUN, finishedAt: new Date(Date.now() - 3_600_000) });
  await page.goto("/fitness/activity/run");
  await page.getByRole("button", { name: "Move to today" }).click({ timeout: 20_000 });
  await expect(page.getByText(/^Planned for/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Move to today" })).toHaveCount(0);
  await expect
    .poll(() => saved(page, "run", "originalLocalDate", "healthKitDateOverride"))
    .toEqual([daysAgo(1), true]);

  await seed("old", {
    name: "Easy Run",
    activityType: "running",
    distanceKm: 4,
    localDate: daysAgo(5),
    finishedAt: new Date(Date.now() - 5 * 86_400_000),
  });
  const dialog = await open(page, "old");
  await expect(dialog.getByLabel("Date")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Move to today" })).toHaveCount(0);
});

test("a watch workout can be matched to one logged here", async ({ page }) => {
  await seed("mine", { name: "Evening run", activityType: "running", distanceKm: 5 });
  await seed(`health-${UUID}`, {
    ...WATCH_RUN,
    healthKitLinkStatus: "needs_review",
    healthKitLinkCandidates: ["mine"],
  });
  const sent: unknown[] = [];
  let status = 409;
  await page.route("**/api/fitness/conduit/link", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({
      status,
      json: status === 409 ? { error: "The Compass and Watch activity types do not match." } : { linked: true },
    });
  });
  await page.goto(`/fitness/activity/health-${UUID}`);
  const card = page.getByRole("region", { name: "Did you also log this in Compass?" });
  await card.getByRole("button", { name: /^Evening run, / }).click({ timeout: 20_000 });
  await expect(card.getByRole("alert")).toContainText("do not match");
  status = 200;
  await card.getByRole("button", { name: "Keep separate" }).click();
  await expect(card.getByRole("alert")).toHaveCount(0);
  expect(sent).toEqual([
    { workoutUUID: UUID, sessionId: "mine" },
    { workoutUUID: UUID, sessionId: null },
  ]);
});

test("strength from the watch is read-only, and Compass workouts open their own page", async ({
  page,
}) => {
  await seedWorkout(uid);
  await seed(`health-${UUID}`, {
    ...WATCH_RUN,
    name: "Strength",
    activityType: "weight_lifting",
    distanceKm: 0,
    linkedSessionId: "past",
    healthKitLinkStatus: "linked",
  });
  await page.goto(`/fitness/activity/health-${UUID}`);
  await expect(page.getByRole("heading", { name: "31 min" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Edit details" })).toHaveCount(0);
  await page.getByRole("link", { name: "Open the one you logged" }).click();
  await expect(page).toHaveURL(/\/workout\/past$/);
  await page.goto("/fitness/activity/past");
  await expect(page).toHaveURL(/\/workout\/past$/, { timeout: 20_000 });
});
