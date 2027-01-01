import { test, expect, type Page } from "@playwright/test";
import {
  clearEmulators,
  completeOnboarding,
  readFirestoreFields,
  signIn,
  signInAs,
} from "./fixtures/auth";
import { seedBudgetLimits, seedMoney, seedWealth } from "./fixtures/money";

async function signOut(page: Page) {
  await page.goto("/settings#account");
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
    await page.goto("/settings#money");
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

  test("the limits closest to running out show in the block", async ({ page }) => {
    const limits = page.getByRole("region", { name: "Left to spend" }).getByRole("list");
    await expect(page.getByRole("region", { name: "Left to spend" })).toBeVisible();
    await expect(limits).toHaveCount(0);

    await seedBudgetLimits(uid);
    const rows = limits.getByRole("button");
    // Health and Transport are both unspent. Only three fit, so Transport is left to the Budget tab.
    await expect(rows).toHaveText([
      /Bills\s*\$5,000\.00 over/,
      /Food\s*\$650\.00 left/,
      /Health\s*\$100\.00 left/,
    ]);
    // Spending moves them at once. Food is chosen already.
    await page.locator("#cashflow-amount").fill("700");
    await page.getByRole("button", { name: "Save entry" }).click();
    await expect(rows.nth(1)).toHaveText(/Food\s*\$50\.00 over/);

    await page.getByRole("button", { name: "Hide amounts" }).click();
    await expect(limits).not.toContainText(/\$\s?\d/);
    await expect(limits).toContainText("over");
    await page.getByRole("button", { name: "Show amounts" }).click();

    await rows.first().click();
    await expect(page.getByRole("tab", { name: "Budget" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("region", { name: "Category limits" })).toContainText("Transport");
    // Listed in full beside it, so not in the block too.
    await expect(limits).toHaveCount(0);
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

test("Net worth asks for an account while there is nothing to add up", async ({ page }) => {
  await clearEmulators();
  await signIn(page);
  await page.goto("/money");
  await page.getByRole("tab", { name: "Net worth" }).click();
  await expect(
    page.getByRole("heading", { name: "Add an account or investment to see your net worth" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open Accounts" }).click();
  await expect(page.getByRole("region", { name: "In your accounts" })).toBeVisible();
});

test("a budget can be created, limited by category and edited", async ({ page }) => {
  await clearEmulators();
  await signIn(page);
  await page.goto("/money");
  await page.getByRole("button", { name: "Create budget" }).click();
  await page.getByRole("dialog").getByLabel("Budget").fill("1000");
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByRole("region", { name: "Left to spend" })).toContainText("$1,000.00");

  await page.getByRole("tab", { name: "Budget" }).click();
  const limits = page.getByRole("region", { name: "Category limits" });
  await expect(limits).toContainText("$0.00 of $1,000.00 assigned");
  await limits.getByRole("button", { name: "Edit limits" }).click();
  await page.getByRole("dialog").getByLabel("Food").fill("300");
  await page.getByRole("button", { name: "Save limits" }).click();
  await expect(limits).toContainText("$300.00 of $1,000.00 assigned, $700.00 unassigned");
  await expect(limits).toContainText("$0.00 of $300.00");

  await page.getByRole("button", { name: "Edit budget" }).click();
  await page.getByRole("dialog").getByLabel("Budget").fill("250");
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(limits).toContainText("$50.00 over the total");
});

test.describe("accounts, insights and net worth", () => {
  let uid: string;

  test.beforeEach(async ({ page }) => {
    await clearEmulators();
    uid = await signIn(page);
    await seedMoney(uid);
    await seedWealth(uid);
    await page.goto("/money");
  });

  test("an account can be added, corrected and deleted", async ({ page }) => {
    await page.getByRole("tab", { name: "Accounts" }).click();
    const total = page.getByRole("region", { name: "In your accounts" });
    // 500.00 checking, 200.00 cash and a debt of 150.00.
    await expect(total).toContainText("$550.00");
    await page.getByRole("button", { name: "Add account" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Savings");
    await dialog.getByLabel("Balance").fill("100");
    await dialog.getByLabel("Card design").selectOption("other");
    await dialog.getByRole("button", { name: "Add account" }).click();
    await expect(total).toContainText("$650.00");

    const choose = async (action: string) => {
      await page.getByRole("button", { name: "More for Savings" }).click();
      await page.getByRole("menuitem", { name: action }).click();
    };
    await choose("Edit");
    await dialog.getByLabel("Balance").fill("40");
    await dialog.getByRole("button", { name: "Save account" }).click();
    await expect(total).toContainText("$590.00");
    await choose("Delete");
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect(total).toContainText("$550.00");
  });

  test("Insights adds up the month and opens what is behind it", async ({ page }) => {
    await page.getByRole("tab", { name: "Insights" }).click();
    await page.getByRole("tab", { name: "Year" }).click();
    const year = page.getByRole("region", { name: /^Net, / });
    await expect(year).toBeVisible();
    await page.getByRole("tab", { name: "Month", exact: true }).click();
    const weeks = page.getByRole("region", { name: "Spending by week" });
    await expect(weeks.getByRole("link").first()).toBeVisible();
    await page
      .getByRole("region", { name: "Spending by category" })
      .getByRole("link", { name: /^Food/ })
      .click();
    await expect(page).toHaveURL(/\/money\/transactions\?.*search=Food/);
    await expect(page.getByRole("button", { name: "More for Lunch" })).toBeVisible();
  });

  test("Net worth takes debts off accounts and investments", async ({ page }) => {
    await page.route("**/api/finance/quote**", (route) =>
      route.fulfill({
        json: {
          quotes: { VOO: { symbol: "VOO", price: 500, change: 5, changePercent: 1, isFallback: false, currency: "USD", updatedAt: Date.now() } },
          usdRates: { USD: 1, PHP: 58 },
        },
      }),
    );
    await page.getByRole("tab", { name: "Net worth" }).click();
    // 700.00 in accounts and 2 shares at 500.00, less 150.00 owed.
    await expect(page.getByRole("region", { name: "Net worth" })).toContainText("$1,550.00");
    const summary = page.getByRole("region", { name: "Have and owe" });
    await expect(summary).toContainText("$1,700.00");
    await expect(summary).toContainText("$150.00");

    await page.getByRole("button", { name: "View investments" }).click();
    await expect(page.getByRole("region", { name: "Portfolio value" })).toContainText("$1,000.00");
    await expect(page.getByRole("region", { name: "Portfolio value" })).toContainText("+$10.00 (+1.01%)");
    await page.getByRole("button", { name: "More for VOO" }).click();
    await page.getByRole("menuitem", { name: "Remove" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await expect(page.getByRole("heading", { name: "Add your first stock or ETF" })).toBeVisible();
  });

  test("Hide amounts masks the other tabs too", async ({ page }) => {
    await page.getByRole("button", { name: "Hide amounts" }).click();
    for (const name of ["Insights", "Budget", "Accounts", "Net worth"]) {
      await page.getByRole("tab", { name }).click();
      await expect(page.getByRole("main")).toContainText("••••••");
      await expect(page.getByRole("main")).not.toContainText(/\$\s?\d/);
    }
  });
});

test("portfolio holdings stay scoped to the signed-in account", async ({ page }) => {
  // Signs in twice, and the login page is slow to start on a busy machine.
  test.slow();
  await clearEmulators();

  await signInAs(page, "finance-a@compass.test");
  await page.goto("/money");
  await page.getByRole("tab", { name: "Investments" }).click();
  await expect(page.getByRole("heading", { name: "Add your first stock or ETF" })).toBeVisible();

  await page.getByRole("button", { name: /^add stock or etf/i }).first().click();
  await page.getByLabel("Ticker").fill("AAPL");
  await page.getByLabel("Position value").fill("1234.56");
  await page.locator("form").getByRole("button", { name: /^add position$/i }).click();
  await expect(page.getByText("AAPL").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Holdings" }).getByText("1 position")).toBeVisible();

  await signOut(page);
  await signInAs(page, "finance-b@compass.test");
  await page.goto("/money");
  await page.getByRole("tab", { name: "Investments" }).click();

  await expect(page.getByRole("heading", { name: "Add your first stock or ETF" })).toBeVisible();
  await expect(page.getByText("AAPL")).not.toBeVisible();
});
