import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, readFirestoreFields, signIn } from "./fixtures/auth";

const DOCUMENTS_URL =
  "http://127.0.0.1:8281/v1/projects/demo-compass-e2e/databases/p-tracker/documents";
const OWNER_HEADERS = {
  "Content-Type": "application/json",
  Authorization: "Bearer owner",
};

type FirestoreValue = Record<string, unknown>;

async function seedDocument(path: string, fields: Record<string, FirestoreValue>) {
  const response = await fetch(`${DOCUMENTS_URL}/${path}`, {
    method: "PATCH",
    headers: OWNER_HEADERS,
    body: JSON.stringify({ fields }),
  });
  if (!response.ok) {
    throw new Error(`Seeding ${path} failed (${response.status}): ${await response.text()}`);
  }
}

async function seedAccounts(uid: string) {
  const updatedAt = { timestampValue: new Date().toISOString() };
  await seedDocument(`users/${uid}/accounts/default-cash-wallet`, {
    name: { stringValue: "Cash Wallet" },
    type: { stringValue: "cash" },
    cardBrand: { stringValue: "wallet" },
    isDefaultCashWallet: { booleanValue: true },
    balanceMinor: { integerValue: "2000" },
    currency: { stringValue: "USD" },
    updatedAt,
  });
  await seedDocument(`users/${uid}/accounts/bpi`, {
    name: { stringValue: "BPI" },
    type: { stringValue: "checking" },
    cardBrand: { stringValue: "bpi" },
    balanceMinor: { integerValue: "50000" },
    currency: { stringValue: "USD" },
    updatedAt,
  });
}

/** A normal expense, so a spending total can prove it excludes the transfer. */
async function seedExpense(uid: string) {
  const now = new Date().toISOString();
  await seedDocument(`users/${uid}/expenses/seeded-lunch`, {
    amountMinor: { integerValue: "1500" },
    currency: { stringValue: "USD" },
    kind: { stringValue: "expense" },
    category: { stringValue: "food" },
    note: { stringValue: "Seeded lunch" },
    localDate: { stringValue: now.slice(0, 10) },
    date: { timestampValue: now },
    createdAt: { timestampValue: now },
    updatedAt: { timestampValue: now },
  });
}

async function readBalances(page: Page, uid: string) {
  const [bank, wallet] = await Promise.all([
    readFirestoreFields(page, `users/${uid}/accounts/bpi`),
    readFirestoreFields(page, `users/${uid}/accounts/default-cash-wallet`),
  ]);
  return {
    bpi: Number(bank?.balanceMinor?.integerValue),
    cash: Number(wallet?.balanceMinor?.integerValue),
  };
}

async function expectBalances(page: Page, uid: string, bpi: number, cash: number) {
  await expect.poll(() => readBalances(page, uid)).toEqual({ bpi, cash });
}

async function readEntry(page: Page, uid: string, kind: string) {
  const response = await page.request.get(`${DOCUMENTS_URL}/users/${uid}/expenses`, {
    headers: OWNER_HEADERS,
  });
  const body = (await response.json()) as {
    documents?: Array<{ fields: Record<string, FirestoreValue> }>;
  };
  return body.documents?.find(({ fields }) => fields.kind?.stringValue === kind)?.fields ?? null;
}

/** Opens the menu of the withdrawal in the list and picks an action. */
async function chooseFromMenu(page: Page, action: "Edit" | "Delete") {
  await page.getByRole("button", { name: "More for Cash withdrawal" }).click();
  await page.getByRole("menuitem", { name: action }).click();
  // Editing starts once the menu has closed.
  if (action === "Edit") await expect(page.getByText(/^Edit (entry|transaction)$/)).toBeVisible();
}

async function withdraw(page: Page, amount: string) {
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("bpi");
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("default-cash-wallet");
  await page.locator("#cashflow-amount").fill(amount);
  await page.getByRole("button", { name: "Withdraw cash" }).click();
  await expect(page.getByText("Cash withdrawal saved: BPI to Cash Wallet.")).toBeVisible();
}

test.describe("transfers", () => {
  let uid: string;

  test.beforeEach(async ({ page }) => {
    await clearEmulators();
    uid = await signIn(page);
    await seedAccounts(uid);
    await page.goto("/money");
    await expect(page.locator("#cashflow-account")).toHaveValue("default-cash-wallet");
  });

  test("a withdrawal moves both balances and is not counted as spending", async ({ page }) => {
    await seedExpense(uid);

    await page.getByRole("button", { name: "Transfer", exact: true }).click();
    await page.locator("#cashflow-amount").fill("40");
    const preview = page.locator('dl[aria-label="Account balances"]');
    await expect(preview).toContainText("$460.00");
    await expect(preview).toContainText("$60.00");
    await page.getByRole("button", { name: "Withdraw cash" }).click();
    await expect(page.getByText("Cash withdrawal saved: BPI to Cash Wallet.")).toBeVisible();

    await expectBalances(page, uid, 46000, 6000);
    const entry = await readEntry(page, uid, "transfer");
    expect(entry?.category?.stringValue).toBe("cash-withdrawal");
    expect(entry?.accountBalanceDeltaMinor?.integerValue).toBe("-4000");
    expect(entry?.toAccountBalanceDeltaMinor?.integerValue).toBe("4000");

    await page.goto("/money/transactions");
    await expect(page.getByText("BPI to Cash Wallet")).toBeVisible();
    const totals = page.locator('section[aria-labelledby="period-totals-title"]');
    await expect(totals).toContainText("$15.00");
    await expect(totals).toContainText("$0.00");
    await expect(totals).not.toContainText("$40.00");
    await expect(totals).not.toContainText("$55.00");
  });

  test("editing a transfer updates both balances", async ({ page }) => {
    await withdraw(page, "40");
    await expectBalances(page, uid, 46000, 6000);

    await chooseFromMenu(page, "Edit");
    await page.locator("#cashflow-amount").fill("100");
    // The preview reverses the saved $40 before applying the new amount.
    const preview = page.locator('dl[aria-label="Account balances"]');
    await expect(preview).toContainText("$400.00");
    await expect(preview).toContainText("$120.00");
    await page.getByRole("button", { name: "Update", exact: true }).click();

    await expect(page.getByText("Cash withdrawal updated: BPI to Cash Wallet.")).toBeVisible();
    await expectBalances(page, uid, 40000, 12000);
  });

  test("deleting reverses both balances and undo restores them", async ({ page }) => {
    await withdraw(page, "40");
    await expectBalances(page, uid, 46000, 6000);

    await chooseFromMenu(page, "Delete");
    // Undo is offered for a few seconds, so use it before reading balances slowly.
    await expect(page.getByText("Cash withdrawal deleted: BPI to Cash Wallet.")).toBeVisible();
    expect(await readBalances(page, uid)).toEqual({ bpi: 50000, cash: 2000 });

    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByText("Cash withdrawal restored: BPI to Cash Wallet.")).toBeVisible();
    await expectBalances(page, uid, 46000, 6000);
  });

  test("double-clicking Undo restores the balances only once", async ({ page }) => {
    await withdraw(page, "40");
    await expectBalances(page, uid, 46000, 6000);

    await chooseFromMenu(page, "Delete");
    await expect(page.getByText("Cash withdrawal deleted: BPI to Cash Wallet.")).toBeVisible();
    // Both clicks land in one task, before React can remove the button.
    await page.getByRole("button", { name: "Undo", exact: true }).evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });

    await expect(page.getByText("Cash withdrawal restored: BPI to Cash Wallet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
    // Give a wrongly queued second write time to land before checking.
    await page.waitForTimeout(500);
    expect(await readBalances(page, uid)).toEqual({ bpi: 46000, cash: 6000 });
  });

  test("Transfer in from an account card prefills the form", async ({ page }) => {
    await page.getByRole("tab", { name: "Accounts" }).click();
    await page.getByRole("button", { name: "Transfer in to BPI" }).click();

    await expect(page.getByLabel("To", { exact: true })).toHaveValue("bpi");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("default-cash-wallet");
    await expect(page.locator("#cashflow-amount")).toBeFocused();
    await expect(page.getByRole("button", { name: "Transfer money" })).toBeVisible();
  });

  test("changing a transfer to an expense restores the destination", async ({ page }) => {
    await withdraw(page, "40");
    await expectBalances(page, uid, 46000, 6000);

    await chooseFromMenu(page, "Edit");
    await page.getByRole("button", { name: "Expense", exact: true }).click();
    await expect(page.locator("#cashflow-account")).toHaveValue("bpi");
    await page.getByRole("button", { name: "Update", exact: true }).click();

    await expectBalances(page, uid, 46000, 2000);
    const entry = await readEntry(page, uid, "expense");
    expect(entry).not.toBeNull();
    expect(Object.keys(entry ?? {}).filter((field) => field.startsWith("toAccount"))).toEqual([]);
  });

  test("filtering transactions by the destination account shows the transfer", async ({ page }) => {
    await seedExpense(uid);
    await withdraw(page, "40");
    await expectBalances(page, uid, 46000, 6000);

    await page.goto("/money/transactions?accountId=default-cash-wallet&accountName=Cash%20Wallet");
    await expect(page.getByText("BPI to Cash Wallet")).toBeVisible();
    await expect(page.getByText("Showing 1–1 of 1 transaction")).toBeVisible();
    await expect(page.getByText("Seeded lunch")).not.toBeVisible();
  });

  test("editing from Transactions corrects both balances", async ({ page }) => {
    await withdraw(page, "40");
    await expectBalances(page, uid, 46000, 6000);

    await page.goto("/money/transactions");
    await chooseFromMenu(page, "Edit");
    const dialog = page.getByRole("dialog", { name: "Edit transaction" });
    await dialog.getByLabel("Amount").fill("100");
    const preview = dialog.locator('dl[aria-label="Account balances"]');
    await expect(preview).toContainText("$400.00");
    await expect(preview).toContainText("$120.00");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    await expectBalances(page, uid, 40000, 12000);

    await chooseFromMenu(page, "Edit");
    await dialog.getByRole("button", { name: "Expense", exact: true }).click();
    await expect(dialog.getByLabel("Paid from")).toHaveValue("bpi");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    await expectBalances(page, uid, 40000, 2000);
  });

  test("deleting from Transactions can be undone", async ({ page }) => {
    await withdraw(page, "40");
    await page.goto("/money/transactions");
    await chooseFromMenu(page, "Delete");
    await expect(page.getByText("Cash withdrawal deleted: BPI to Cash Wallet.")).toBeVisible();
    await expectBalances(page, uid, 50000, 2000);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByText("Cash withdrawal restored: BPI to Cash Wallet.")).toBeVisible();
    await expectBalances(page, uid, 46000, 6000);
  });
});
