import { test, expect, type Page } from "@playwright/test";
import {
  clearEmulators,
  completeOnboarding,
  readFirestoreFields,
  signIn,
  signInAs,
} from "./fixtures/auth";
import { seedMoney } from "./fixtures/money";

async function signOut(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: /^sign out$/i }).click();
  await page.waitForURL((u) => u.pathname.startsWith("/login"), {
    timeout: 15_000,
  });
}

test.describe("cash flow", () => {
  test.beforeEach(async ({ page }) => {
    await clearEmulators();
    await signIn(page);
    await completeOnboarding(page);
    await page.goto("/money");
  });

  test("add an expense and see it in This Month list", async ({ page }) => {
    await page.locator("#cashflow-amount").fill("12.50");
    await page.getByRole("button", { name: /save entry/i }).click();
    // Total updates and entry shows in the list.
    await expect(page.getByText(/12\.50/).first()).toBeVisible();
  });

  test("regression — add an income with no note succeeds", async ({ page }) => {
    // This used to throw "Function addDoc() called with invalid data (note: undefined)".
    await page.getByRole("button", { name: "Income", exact: true }).click();
    await page.locator("#cashflow-amount").fill("2000");
    await page.getByRole("button", { name: /save entry/i }).click();
    // Scope to the app's red error banner — Next adds a permanent
    // role="alert" route announcer.
    await expect(
      page.locator('[role="alert"]:not(#__next-route-announcer__)'),
    ).not.toBeVisible();
    await expect(page.getByText(/2,?000|2000\.00/).first()).toBeVisible();
  });

  test("add an expense WITH a note still works", async ({ page }) => {
    await page.locator("#cashflow-amount").fill("8");
    await page.getByLabel("Note").fill("lunch");
    await page.getByRole("button", { name: /save entry/i }).click();
    await expect(page.getByText("lunch")).toBeVisible();
  });

  test("add a recurring fee and surface monthly commitment", async ({ page }) => {
    await page.goto("/settings");
    await page.getByRole("button", { name: "Add fee" }).click();
    const form = page.locator("#recurring-fee-form");
    await form.getByPlaceholder("e.g. Spotify").fill("Spotify");
    await form.locator("#recurring-fee-amount").fill("10");
    await form.getByRole("button", { name: "Add fee" }).click();

    await expect(page.getByText("Spotify")).toBeVisible();
    await page.goto("/money");
    await expect(page.getByText("Spotify")).toBeVisible();
    await expect(page.getByText(/1 active · .*10\.00 a month/i)).toBeVisible();
  });
});

test.describe("budget, fees and hidden amounts", () => {
  let uid: string;

  test.beforeEach(async ({ page }) => {
    await clearEmulators();
    uid = await signIn(page);
    await seedMoney(uid);
    await page.goto("/money");
  });

  test("shows what is left, counting only this period's expenses", async ({ page }) => {
    const block = page.getByRole("region", { name: "Left to spend" });
    await expect(block).toContainText("$8,650.00");
    await expect(block).toContainText("$21,350.00 of $30,000.00 spent");

    await page.locator("#cashflow-amount").fill("9000");
    await page.getByRole("button", { name: "Save entry" }).click();
    const over = page.getByRole("region", { name: "Over budget by" });
    await expect(over).toContainText("$350.00");
    await expect(over).toContainText("$30,350.00 of $30,000.00 spent");
  });

  test("Hide amounts masks every amount, on both pages", async ({ page }) => {
    const main = page.getByRole("main");
    await expect(main).toContainText("$8,650.00");
    await expect(page.getByRole("region", { name: "Upcoming fees" })).toContainText("$1,699.00");
    await page.getByRole("button", { name: "Hide amounts" }).click();
    await expect(main).not.toContainText(/\$\s?\d/);

    await page.getByRole("link", { name: "View all" }).click();
    await expect(page.getByRole("heading", { name: "Transactions", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "More for Lunch" })).toBeVisible();
    await expect(main).not.toContainText(/\$\s?\d/);
    await page.getByRole("button", { name: "Show amounts" }).click();
    await expect(main).toContainText("$1,350.00");
  });

  test("Start fresh closes the old period and opens a new one", async ({ page }) => {
    await page.getByRole("button", { name: "Start fresh" }).click();
    const dialog = page.getByRole("dialog", { name: "Start fresh" });
    await dialog.getByLabel("Budget for this period").fill("5000");
    await dialog.getByRole("button", { name: "Start fresh" }).click();
    await expect(dialog).toBeHidden();
    // Only today's lunch falls in the new period.
    const block = page.getByRole("region", { name: "Left to spend" });
    await expect(block).toContainText("$3,650.00");
    await expect(block).toContainText("$1,350.00 of $5,000.00 spent");
    const old = await readFirestoreFields(page, `users/${uid}/budgets/current`);
    expect(old?.active?.booleanValue).toBe(false);
    expect(Number(old?.amountMinor?.integerValue)).toBe(3_000_000);
  });

  test("a fee can be paused, edited and deleted", async ({ page }) => {
    const fees = page.getByRole("region", { name: "Upcoming fees" });
    await expect(fees).toContainText("2 active · $1,699.00 a month · 1 due soon");
    await expect(fees).toContainText("3 days late");
    const choose = async (action: string) => {
      await fees.getByRole("button", { name: "More for Lunch" }).click();
      await page.getByRole("menuitem", { name: action }).click();
    };
    await choose("Pause");
    await expect(fees).toContainText("1 active");
    await choose("Resume");
    await choose("Edit");
    await page.getByRole("dialog", { name: "Edit fee" }).getByLabel("Amount").fill("20");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(fees).toContainText("2 active · $20.00 a month");
    await choose("Delete");
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(fees.getByRole("button", { name: "More for Lunch" })).toHaveCount(0);
    await expect(fees).toContainText("1 active");
  });

  test("Transactions searches, filters and totals a period", async ({ page }) => {
    await page.goto("/money/transactions?dateScope=all");
    const totals = page.getByRole("region", { name: /^Spent, all time/ });
    await expect(totals).toContainText("$31,349.00");
    await expect(totals).toContainText("Income $18,000.00");
    await expect(page.getByText("Showing 1–4 of 4 transactions")).toBeVisible();

    await page.getByLabel("Type").selectOption("income");
    await expect(page.getByText("Showing 1–1 of 1 transaction")).toBeVisible();
    await page.getByLabel("Type").selectOption("all");
    await page.getByRole("searchbox").fill("laptop");
    await expect(page.getByText("Showing 1–1 of 1 transaction")).toBeVisible();
    await expect(page.getByText("Old laptop")).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.getByRole("searchbox")).toHaveValue("");
  });
});

test("portfolio holdings stay scoped to the signed-in account", async ({ page }) => {
  // Signs in twice, and the login page is slow to start on a busy machine.
  test.slow();
  await clearEmulators();

  await signInAs(page, "finance-a@compass.test");
  await page.goto("/money");
  await page.getByRole("tab", { name: "Investments" }).click();
  await expect(page.getByText("No stock or ETF positions yet.")).toBeVisible();

  await page.getByRole("button", { name: /^add (stock|position|stock or etf)/i }).first().click();
  await page.getByPlaceholder("Ticker symbol").fill("AAPL");
  await page.getByPlaceholder("0.00", { exact: true }).fill("1234.56");
  await page.locator("form").getByRole("button", { name: /^add position$/i }).click();
  await expect(page.getByText("AAPL").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText("1 stock and ETF positions")).toBeVisible();

  await signOut(page);
  await signInAs(page, "finance-b@compass.test");
  await page.goto("/money");
  await page.getByRole("tab", { name: "Investments" }).click();

  await expect(page.getByText("No stock or ETF positions yet.")).toBeVisible();
  await expect(page.getByText("0 stock and ETF positions")).toBeVisible();
  await expect(page.getByText("AAPL")).not.toBeVisible();
});
