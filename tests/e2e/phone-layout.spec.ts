import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, seedUserDocument, signIn } from "./fixtures/auth";
import { seedCalendar } from "./fixtures/calendar";
import { seedActivity, seedProgram, seedWorkout } from "./fixtures/fitness";
import { seedGoals } from "./fixtures/goals";
import { daysAgo, seedBusyHome } from "./fixtures/home";
import { seedFinishedTodos, seedProjects } from "./fixtures/projects";
import { seedBudgetLimits, seedMoney, seedWealth } from "./fixtures/money";

/**
 * The phone rules every restyled page must meet. See
 * docs/COMPASS_DESIGN_ROLLOUT_PLAN.md.
 *
 * `known` lists what a page still breaks. Restyling a page empties its list:
 * the test fails both for a new problem and for one that is listed but gone.
 */
type Rule = "sideways" | "cut off" | "small controls" | "zooming fields" | "tiny text";

const PAGES: { path: string; known: Rule[] }[] = [
  { path: "/today", known: [] },
  { path: "/", known: [] },
  { path: "/nutrition", known: [] },
  { path: "/nutrition/history", known: [] },
  { path: "/fitness", known: [] },
  { path: "/fitness/running", known: [] },
  { path: "/fitness/sports", known: [] },
  { path: "/workout", known: [] },
  { path: "/workout/program", known: [] },
  { path: "/calendar", known: [] },
  { path: "/projects", known: [] },
  { path: "/goals", known: [] },
  { path: "/todos", known: [] },
  { path: "/todos?tab=routines", known: [] },
  { path: "/money", known: [] },
  { path: "/money/transactions", known: [] },
  { path: "/nori", known: [] },
  { path: "/settings", known: [] },
  { path: "/check-in", known: [] },
];

async function brokenRules(
  page: Page,
  within = "main, nav[aria-label='Primary']",
): Promise<Rule[]> {
  return page.evaluate((within) => {
    const width = document.documentElement.clientWidth;
    const isShown = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.width > 1 && box.height > 1 && getComputedStyle(element).visibility !== "hidden";
    };
    const scrollsSideways = (element: Element | null) => {
      for (let node = element; node && node !== document.body; node = node.parentElement) {
        if (["auto", "scroll"].includes(getComputedStyle(node).overflowX)) return true;
      }
      return false;
    };
    // Bank cards are drawn like the real ones: small print, and shapes that run
    // past the card's edge, which clips them. See DESIGN.md.
    const isArtwork = (element: Element) => Boolean(element.closest("[data-artwork]"));
    const fontSize = (element: Element) => parseFloat(getComputedStyle(element).fontSize);
    const shown = [...document.querySelectorAll(within)]
      .flatMap((root) => [...root.querySelectorAll("*")])
      .filter(isShown);
    const controls = shown.filter((element) =>
      element.matches(
        "button, a[href], select, textarea, input:not([type=hidden]):not([type=checkbox]):not([type=radio])",
      ),
    );

    const rules: [string, boolean][] = [
      ["sideways", document.documentElement.scrollWidth > width],
      [
        "cut off",
        shown.some(
          (element) =>
            element.getBoundingClientRect().right > width + 1 &&
            !scrollsSideways(element) &&
            !isArtwork(element),
        ),
      ],
      ["small controls", controls.some((element) => element.getBoundingClientRect().height < 43.5)],
      [
        "zooming fields",
        controls.some((element) => element.matches("input, select, textarea") && fontSize(element) < 16),
      ],
      [
        "tiny text",
        shown.some(
          (element) =>
            fontSize(element) < 12 &&
            !isArtwork(element) &&
            [...element.childNodes].some(
              (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
            ),
        ),
      ],
    ];
    return rules.filter(([, broken]) => broken).map(([rule]) => rule);
  }, within) as Promise<Rule[]>;
}

/** What the page breaks at any of the phone widths. */
async function brokenOnPhones(page: Page, within?: string): Promise<Rule[]> {
  const found = new Set<Rule>();
  for (const width of [390, 360, 320]) {
    await page.setViewportSize({ width, height: 740 });
    // A dialog is slightly smaller than its final size while it opens.
    await page.evaluate(() =>
      Promise.allSettled(
        document
          .getAnimations()
          .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
          .map((animation) => animation.finished),
      ),
    );
    for (const rule of await brokenRules(page, within)) found.add(rule);
  }
  return [...found].sort();
}

const LONG_NAME =
  "Finish the quarterly report for the accounting department and send it to everyone";

test.describe("phone layout", () => {
  let uid: string;

  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-chromium", "Phone sizes only");
    await clearEmulators();
    uid = await signIn(page);
    await seedUserDocument(uid, "todos/report", {
      title: LONG_NAME,
      done: false,
      dueDate: "2024-01-15",
      recurrence: "weekly",
      priority: "high",
    });
    await seedUserDocument(uid, "routines/report", {
      name: LONG_NAME,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      active: true,
      done: {},
      timeBlock: "morning",
    });
  });

  for (const { path, known } of PAGES) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("main h1").first()).toBeVisible();
      await expect(page.locator("main .animate-pulse")).toHaveCount(0);

      expect(await brokenOnPhones(page)).toEqual([...known].sort());
    });
  }

  test("Home with a lot to show", async ({ page }) => {
    test.slow(); // Saves many entries first.
    await seedBusyHome(uid);
    await seedUserDocument(uid, "projects/report", {
      name: LONG_NAME,
      createdAt: new Date(),
      columns: [],
    });
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Recent PRs" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Trends" })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
  });

  test("Nutrition with food, its dialogs and its history", async ({ page }) => {
    const food = { name: LONG_NAME, calories: 1240, proteinG: 82.5, carbsG: 130, fatG: 34 };
    for (const [index, days] of [0, 9, 18, 1, 2, 3].entries()) {
      await seedUserDocument(uid, `daily/${daysAgo(days)}`, {
        localDate: daysAgo(days),
        loggedMeals: ["breakfast", "lunch", "snack"].map((category) => ({
          ...food,
          id: `${category}-${index}`,
          category,
          createdAt: new Date(),
        })),
      });
    }
    await page.goto("/nutrition");
    await expect(page.getByRole("region", { name: "Breakfast" })).toContainText(LONG_NAME);
    expect(await brokenOnPhones(page)).toEqual([]);

    const expectDialogToFit = async (name: string) => {
      await expect(page.getByRole("dialog", { name })).toBeVisible();
      expect(await brokenOnPhones(page, "[role=dialog]")).toEqual([]);
    };
    await page.getByRole("button", { name: `Add ${LONG_NAME}` }).click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByRole("button", { name: "Log dinner" }).click();
    await page.getByRole("button", { name: "Chicken breast" }).click();
    await expectDialogToFit("Log food");
    await page.getByRole("button", { name: "Adjust details" }).click();
    await expectDialogToFit("Log food");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Food library" }).click();
    await expectDialogToFit("Food library");
    await page.getByRole("button", { name: "Add a food" }).click();
    await expectDialogToFit("New food");
    await page.getByLabel("Food name").fill(LONG_NAME);
    for (const label of ["Calories", "Protein", "Carbs", "Fat"]) {
      await page.getByRole("dialog").getByLabel(label).fill("1240");
    }
    await page.getByRole("button", { name: "Save food" }).click();
    await expect(page.getByLabel("Search saved foods")).toBeVisible();
    await expectDialogToFit("Food library");
    await page.getByRole("button", { name: `Delete ${LONG_NAME}` }).click();
    await expectDialogToFit(`Delete "${LONG_NAME}"?`);
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: LONG_NAME }).first().click();
    await expectDialogToFit(LONG_NAME);

    await page.goto("/nutrition/history");
    await page.locator("details summary").first().click();
    await expect(page.getByRole("link", { name: "Open this day" })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
  });

  test("Fitness with a program, activity and its dialogs", async ({ page }) => {
    test.slow();
    await seedProgram(uid, LONG_NAME);
    await seedActivity(uid, LONG_NAME);
    const expectDialogToFit = async (name: string) => {
      await expect(page.getByRole("dialog", { name })).toBeVisible();
      expect(await brokenOnPhones(page, "[role=dialog]")).toEqual([]);
    };

    for (const path of ["/fitness", "/workout", "/fitness/running", "/fitness/sports"]) {
      await page.goto(path);
      const recent = page.getByRole("region", { name: /^(Last workout|Recent)/ });
      await expect(recent).toBeVisible();
      expect(await brokenOnPhones(page), path).toEqual([]);
    }

    await page.getByRole("button", { name: "Log sport" }).click();
    await page.getByRole("button", { name: "Competitive match" }).click();
    await expectDialogToFit("Log sport");
    await page.goto("/fitness");
    await page.getByRole("button", { name: "Log run" }).click();
    await expectDialogToFit("Log run");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Set targets" }).click();
    await expectDialogToFit("Weekly targets");

    await page.goto("/workout");
    await page.getByRole("button", { name: `More for ${LONG_NAME}` }).click();
    await page.getByRole("menuitem", { name: "View details" }).click();
    await expectDialogToFit(LONG_NAME);
    await page.getByRole("button", { name: "Swap" }).click();
    await expectDialogToFit("Edit Lower body");
    await page.getByRole("button", { name: `Swap ${LONG_NAME}` }).click();
    await page.getByRole("button", { name: "Create custom exercise" }).click();
    await expectDialogToFit("Swap exercise");
  });

  test("Spending and Transactions, with their dialogs", async ({ page }) => {
    await seedMoney(uid, LONG_NAME);
    await seedBudgetLimits(uid, LONG_NAME.toLowerCase().slice(0, 32));
    const expectDialogToFit = async (name: string) => {
      await expect(page.getByRole("dialog", { name })).toBeVisible();
      expect(await brokenOnPhones(page, "[role=dialog]")).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name })).toBeHidden();
    };

    await page.goto("/money");
    await expect(page.getByRole("region", { name: "Left to spend" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Category limits" })).toBeVisible();
    await expect(page.getByRole("button", { name: `More for ${LONG_NAME}` })).toHaveCount(2);
    expect(await brokenOnPhones(page)).toEqual([]);
    await page.getByRole("button", { name: "Transfer", exact: true }).click();
    await expect(page.getByLabel("From", { exact: true })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);

    await page.getByRole("button", { name: "Start fresh" }).click();
    await page.getByRole("checkbox").check();
    await expect(page.getByRole("dialog").getByLabel(LONG_NAME)).toBeVisible();
    await expectDialogToFit("Start fresh");
    await page.getByRole("button", { name: "Add fee" }).click();
    await expectDialogToFit("Add fee");

    await page.goto("/money/transactions?dateScope=custom");
    await page.getByRole("button", { name: "More filters" }).click();
    await expect(page.getByRole("button", { name: `More for ${LONG_NAME}` })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
    await page.getByRole("button", { name: `More for ${LONG_NAME}` }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await expectDialogToFit("Edit transaction");
  });

  test("the other Finances tabs, with their dialogs", async ({ page }) => {
    test.slow();
    await seedMoney(uid, LONG_NAME);
    await seedWealth(uid, LONG_NAME);
    const expectDialogToFit = async (name: string) => {
      await expect(page.getByRole("dialog", { name })).toBeVisible();
      expect(await brokenOnPhones(page, "[role=dialog]")).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name })).toBeHidden();
    };
    const openTab = async (name: string, region: string) => {
      await page.getByRole("tab", { name, exact: true }).click();
      await expect(page.getByRole("region", { name: region })).toBeVisible();
      expect(await brokenOnPhones(page), name).toEqual([]);
    };
    await page.goto("/money");
    await openTab("Insights", "Upcoming fees");
    await openTab("Year", "Recurring fees");
    await openTab("Outlook", "What if");
    await openTab("Budget", "Category limits");
    await page.getByRole("button", { name: "Edit limits" }).click();
    await expectDialogToFit("Category limits");
    await page.getByRole("button", { name: "Edit budget" }).click();
    await expectDialogToFit("Edit budget");
    await openTab("Accounts", "In your accounts");
    await page.getByRole("button", { name: "Add account" }).click();
    await expectDialogToFit("Add account");
    await page.getByRole("button", { name: `Open ${LONG_NAME} account details` }).click();
    await expect(page.getByRole("region", { name: "Latest transactions" })).toBeVisible();
    await expectDialogToFit(LONG_NAME);
    await openTab("Investments", "Holdings");
    await page.getByRole("button", { name: "Add stock or ETF" }).click();
    await expectDialogToFit("Add stock or ETF");
    await openTab("Net worth", "What it is made of");
  });

  test("every Calendar view, with its dialogs", async ({ page }) => {
    test.slow();
    // Without an open todo the calendar is empty.
    await seedUserDocument(uid, "todos/report", { title: LONG_NAME, done: true });
    await page.goto("/calendar");
    for (const view of ["Agenda", "Month"]) {
      await page.getByRole("tab", { name: view }).click();
      await expect(page.getByRole("region", { name: "Quick add" })).toBeVisible();
      expect(await brokenOnPhones(page), `empty ${view}`).toEqual([]);
    }
    await seedProgram(uid, LONG_NAME, LONG_NAME);
    await seedCalendar(uid, LONG_NAME);
    for (const view of ["Agenda", "Day", "Week", "Month"]) {
      await page.getByRole("tab", { name: view }).click();
      await expect(page.getByRole("button", { name: `More for ${LONG_NAME}` }).first()).toBeVisible();
      expect(await brokenOnPhones(page), view).toEqual([]);
    }
    await page.getByRole("button", { name: "Add event" }).click();
    for (const kind of ["Event", "Class", "Todo"]) {
      await page.getByRole("dialog").getByRole("button", { name: kind, exact: true }).click();
      expect(await brokenOnPhones(page, "[role=dialog]"), kind).toEqual([]);
    }
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  });

  test("Projects, a board and its dialogs", async ({ page }) => {
    test.slow();
    await page.goto("/projects");
    await expect(page.getByRole("region", { name: "Blog post" })).toBeVisible();
    expect(await brokenOnPhones(page), "empty").toEqual([]);
    await seedProjects(uid, LONG_NAME);
    await seedFinishedTodos(uid, LONG_NAME);
    await expect(page.getByRole("region", { name: "Product video" })).toBeVisible();
    for (const name of ["Due soon", "Finished lately", "Todos finished"]) {
      await expect(page.getByRole("region", { name })).toBeVisible();
    }
    expect(await brokenOnPhones(page)).toEqual([]);
    const expectDialogToFit = async (name: string) => {
      await expect(page.getByRole("dialog", { name })).toBeVisible();
      expect(await brokenOnPhones(page, "[role=dialog]"), name).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name })).toBeHidden();
    };
    await page.getByRole("button", { name: "New project" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await brokenOnPhones(page, "[role=dialog]")).toEqual([]);
    await page.getByRole("dialog").getByRole("button", { name: "Content" }).click();
    await expectDialogToFit("New project");

    await page.getByRole("button", { name: `Open ${LONG_NAME} board` }).click();
    for (const column of ["Backlog 2", `${LONG_NAME} 0`, "Done 5"]) {
      await page.getByRole("tab", { name: column }).click();
      expect(await brokenOnPhones(page), column).toEqual([]);
    }
    await page.getByRole("button", { name: "Add todo", exact: true }).click();
    await expectDialogToFit("Add todo");
  });

  test("Goals and its dialogs", async ({ page }) => {
    test.slow();
    await page.goto("/goals");
    await expect(page.getByRole("button", { name: "Use Finish a course" })).toBeVisible();
    expect(await brokenOnPhones(page), "empty").toEqual([]);
    await seedGoals(uid, LONG_NAME);
    await expect(page.getByRole("region", { name: "Finished goals" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Milestones ahead" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add next step to today" })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
    await page
      .getByRole("region", { name: "Personal", exact: true })
      .getByRole("button", { name: LONG_NAME })
      .click();
    await expect(page.getByRole("dialog", { name: LONG_NAME })).toBeVisible();
    expect(await brokenOnPhones(page, "[role=dialog]")).toEqual([]);
    await page.getByRole("button", { name: "Edit Take the exam" }).click();
    expect(await brokenOnPhones(page, "[role=dialog]"), "a milestone").toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    await page.getByRole("button", { name: "New goal" }).click();
    const dialog = page.getByRole("dialog", { name: "New goal" });
    for (const step of ["Area", "Goal", "Main number", "Second number", "Finish"]) {
      await expect(dialog.getByText(`: ${step}`)).toBeVisible();
      if (step === "Goal") await dialog.getByLabel("Goal", { exact: true }).fill(LONG_NAME);
      expect(await brokenOnPhones(page, "[role=dialog]"), step).toEqual([]);
      if (step !== "Finish") await dialog.getByRole("button", { name: "Next" }).click();
    }
  });

  test("every Settings section, connected and with long names", async ({ page }) => {
    test.slow();
    await seedMoney(uid, LONG_NAME);
    await page.route("**/api/integrations/google-calendar/status", (route) =>
      route.fulfill({
        json: { status: { status: "connected", accountEmail: `${"long".repeat(12)}@example.com` } },
      }),
    );
    await page.route("**/api/integrations/google-calendar/calendars", (route) =>
      route.fulfill({ json: { calendars: [{ id: "a", summary: LONG_NAME, primary: true }] } }),
    );
    const time = new Date().toISOString();
    await page.route("**/api/fitness/conduit/token", (route) =>
      route.fulfill({
        json: {
          status: {
            status: "connected",
            hasToken: true,
            credentialCreatedAt: time,
            lastReceivedAt: time,
            lastImportedAt: time,
            lastTestConnectionAt: time,
            lastSyncError: null,
            lastAcceptedCount: 12,
            lastDedupedCount: 3,
            lastDeletedCount: 0,
            lastSkippedWorkoutSources: [
              { name: LONG_NAME, bundleId: "com.example.workouts.something", productType: "Watch" },
            ],
          },
        },
      }),
    );
    await page.goto("/settings");
    for (const [tab, text] of [
      ["Appearance", "Motion"],
      ["Preferences", "Reporting currency"],
      ["Targets", "Daily fat"],
      ["Schedule", "Daily reminder"],
      ["Integrations", "Revoke"],
      ["Finances", LONG_NAME],
      ["Account", "Delete everything"],
    ]) {
      await page.getByRole("tab", { name: tab }).click();
      await expect(page.getByText(text).first()).toBeVisible();
      if (tab === "Integrations") {
        await page.getByText("How to set it up").click();
        await expect(page.getByRole("checkbox", { name: LONG_NAME })).toBeVisible();
      }
      expect(await brokenOnPhones(page), tab).toEqual([]);
    }
  });

  test("a workout being done, its dialogs, and after finishing", async ({ page }) => {
    test.slow();
    await seedWorkout(uid, LONG_NAME);
    await page.goto("/workout/live");
    const list = page.getByRole("region", { name: "Exercises" });
    await expect(list).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
    const expectDialogToFit = async (name: string) => {
      await expect(page.getByRole("dialog", { name })).toBeVisible();
      expect(await brokenOnPhones(page, "[role=dialog]"), name).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name })).toBeHidden();
    };
    await page.getByRole("button", { name: /^Add RPE/ }).click();
    await expectDialogToFit("How hard was it?");
    await page.getByRole("button", { name: /Set 1/ }).click();
    await expectDialogToFit("Set 1 of Back squat");

    // The largest weight still shows in full on the smallest phone.
    await page.setViewportSize({ width: 320, height: 740 });
    const weight = page.getByLabel("Weight", { exact: false }).and(page.locator("input"));
    await weight.fill("102.5");
    expect(await weight.evaluate((input) => input.scrollWidth <= input.clientWidth)).toBe(true);

    await list.getByRole("button", { name: LONG_NAME }).click();
    await expect(page.getByRole("heading", { name: LONG_NAME })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
    await page.goto("/workout/past");
    await expect(page.getByText("Workout finished")).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
  });

  test("the program and its dialogs, with long names", async ({ page }) => {
    test.slow();
    await seedProgram(uid, LONG_NAME, LONG_NAME);
    await page.goto("/workout/program");
    await expect(page.getByRole("region", { name: "Lower body" })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
    const expectDialogToFit = async (name: string) => {
      await expect(page.getByRole("dialog", { name })).toBeVisible();
      expect(await brokenOnPhones(page, "[role=dialog]"), name).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name })).toBeHidden();
    };
    await page.getByRole("button", { name: "Add workout" }).click();
    await expectDialogToFit("Add workout");
    await page.getByRole("button", { name: "Switch program" }).click();
    await expectDialogToFit("Switch program");
    await page.getByRole("button", { name: "Edit exercises in Lower body" }).click();
    await expectDialogToFit("Lower body");
  });

  test("an exercise with a long name and history", async ({ page }) => {
    await seedWorkout(uid, LONG_NAME);
    await seedUserDocument(uid, "exercises/back-squat", {
      name: LONG_NAME,
      primaryMuscle: "quads",
      category: "compound",
      seeded: false,
    });
    for (const days of [14, 21, 28]) {
      await seedUserDocument(uid, `sessions/older-${days}`, {
        localDate: daysAgo(days),
        date: new Date(Date.now() - days * 86_400_000),
        status: "completed",
        name: LONG_NAME,
        activityType: "weight_lifting",
        sets: [{ exerciseId: "back-squat", order: 0, weightKg: 102.5 - days, reps: 12 }],
      });
    }
    await page.goto("/exercise/back-squat");
    await expect(page.getByRole("region", { name: "Estimated one-rep max" })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
  });

  test("an activity from the watch with everything on it, and its form", async ({ page }) => {
    const uuid = "0f6b1b0e-3c1d-4f7a-9a51-2b7c5f0d9e11";
    await seedUserDocument(uid, "sessions/mine", {
      localDate: daysAgo(1),
      date: new Date(),
      status: "completed",
      source: "compass",
      name: LONG_NAME,
      activityType: "running",
      sets: [],
    });
    await seedUserDocument(uid, `sessions/health-${uuid}`, {
      localDate: daysAgo(1),
      originalLocalDate: daysAgo(3),
      date: new Date(),
      status: "completed",
      source: "apple_health",
      healthKitWorkoutUUID: uuid,
      healthKitStatus: "deleted",
      healthKitLinkStatus: "needs_review",
      healthKitLinkCandidates: ["mine"],
      healthKitSourceName: LONG_NAME,
      healthKitSourceProductType: "Watch7,5",
      healthKitSourceBundleIdentifier: "com.apple.health.A1B2C3D4-1234-5678-9ABC-DEF012345678",
      name: LONG_NAME,
      activityType: "running",
      distanceKm: 21.1,
      durationMin: 118,
      paceMinPerKm: 5.61,
      caloriesBurned: 1540,
      averageHeartRateBpm: 156,
      minHeartRateBpm: 92,
      maxHeartRateBpm: 181,
      runSplits: [1, 2, 3].map((index) => ({ index, durationSeconds: 330 + index })),
      notes: LONG_NAME,
      sets: [],
    });
    await page.goto(`/fitness/activity/health-${uuid}`);
    await expect(page.getByRole("button", { name: new RegExp(LONG_NAME.slice(0, 20)) })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
    await page.getByRole("button", { name: "Edit details" }).click();
    await expect(page.getByRole("dialog", { name: "Edit details" })).toBeVisible();
    expect(await brokenOnPhones(page, "[role=dialog]")).toEqual([]);
  });

  test("a past day with everything on it", async ({ page }) => {
    await seedActivity(uid, LONG_NAME);
    await seedUserDocument(uid, `daily/${daysAgo(14)}`, {
      localDate: daysAgo(14),
      bodyweightKg: 102.5,
      sleepHours: 7.5,
      sleepQuality: 4,
      mood: 3,
      waterMl: 2750,
      steps: 12_480,
      calories: 2840,
      proteinG: 182,
      carbsG: 310,
      fatG: 84,
      priorities: [{ id: "a", title: LONG_NAME, outcome: "partly_done" }],
      note: LONG_NAME,
      wins: LONG_NAME,
    });
    await page.goto(`/history/${daysAgo(14)}`);
    await expect(page.getByRole("region", { name: "Activity" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Food" })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);
  });

  test("a chat with Nori and its list of chats", async ({ page }) => {
    const messages = [
      { role: "user", content: `${LONG_NAME}, and tell me what is left` },
      { role: "assistant", content: `**Two** things are left:\n\n- ${LONG_NAME}\n- \`code\`` },
      {
        role: "assistant",
        content: "",
        toolCalls: [
          {
            id: "call-1",
            name: "add_todo",
            arguments: JSON.stringify({ title: LONG_NAME, dueDate: "2026-01-15" }),
          },
        ],
      },
    ];
    await seedUserDocument(uid, "noriThreads/default", {
      title: LONG_NAME,
      lastMessageAt: new Date(),
    });
    for (const [index, { toolCalls = [], ...message }] of messages.entries()) {
      await seedUserDocument(uid, `noriThreads/default/messages/m${index}`, {
        threadId: "default",
        createdAt: new Date(Date.now() + index * 1000),
        toolCalls,
        ...message,
      });
    }
    await page.goto("/nori");
    await expect(page.getByRole("button", { name: "Confirm" })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);

    await page.getByRole("button", { name: "Chats" }).click();
    await expect(page.getByRole("dialog", { name: "Chats" })).toBeVisible();
    expect(await brokenOnPhones(page, "[role=dialog]")).toEqual([]);
  });

  test("todo and routine dialogs", async ({ page }) => {
    const expectDialogToFit = async (name: string) => {
      await expect(page.getByRole("dialog", { name })).toBeVisible();
      expect(await brokenOnPhones(page, "[role=dialog]")).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name })).toBeHidden();
    };
    const openFromMenu = async (item: string) => {
      await page.getByRole("button", { name: `More for ${LONG_NAME}` }).click();
      await page.getByRole("menuitem", { name: item }).click();
    };

    await page.goto("/todos");
    await openFromMenu("Edit");
    await expectDialogToFit("Edit todo");
    await openFromMenu("Delete");
    await expectDialogToFit(`Delete "${LONG_NAME}"?`);

    await page.goto("/todos?tab=routines");
    await openFromMenu("Edit");
    await expectDialogToFit("Edit routine");
    await page.getByRole("button", { name: /change an earlier day/i }).click();
    await expectDialogToFit(LONG_NAME);
    await page.getByRole("button", { name: "Edit times of day" }).click();
    await expectDialogToFit("Times of day");

    // The choices that appear once a routine is being named.
    await page.getByPlaceholder("New routine").fill("Read");
    await expect(page.getByRole("group", { name: "Time of day" })).toBeVisible();
    expect(await brokenOnPhones(page)).toEqual([]);

    await page.goto("/today");
    await page.getByRole("button", { name: "Manage routines" }).click();
    await expectDialogToFit("Manage routines");
  });
});
