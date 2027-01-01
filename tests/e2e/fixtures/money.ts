import { seedUserDocument } from "./auth";
import { daysAgo } from "./home";

/**
 * A monthly budget of 30,000.00 with 21,350.00 spent, some income, two
 * accounts and three upcoming fees. `name` is used for a note, an account and
 * a fee.
 */
export async function seedMoney(uid: string, name = "Lunch"): Promise<void> {
  const entry = (id: string, fields: Record<string, string | number>, days = 0) =>
    [
      `expenses/${id}`,
      {
        currency: "USD",
        kind: "expense",
        category: "food",
        accountId: "bpi",
        accountName: name,
        localDate: daysAgo(days),
        date: new Date(Date.now() - days * 86_400_000),
        ...fields,
      },
    ] as const;
  await Promise.all(
    [
      [
        "budgets/current",
        {
          name: "This month",
          mode: "allowance",
          amountMinor: 3_000_000,
          currency: "USD",
          startDate: daysAgo(3),
          endDate: daysAgo(-10),
          active: true,
        },
      ] as const,
      ["accounts/bpi", { name, type: "checking", balanceMinor: 50_000, currency: "USD" }] as const,
      entry("lunch", { amountMinor: 135_000, note: name }),
      entry("rent", { amountMinor: 2_000_000, category: "bills" }, 1),
      entry("pay", { amountMinor: 1_800_000, kind: "income", category: "salary" }, 2),
      // Before the budget started, so it does not count.
      entry("old", { amountMinor: 999_900, note: "Old laptop" }, 5),
      [
        "recurringFees/internet",
        { name, amountMinor: 169_900, currency: "USD", category: "bills", cadence: "monthly", nextDueDate: daysAgo(-5), active: true },
      ] as const,
      [
        "recurringFees/phone",
        { name: "Phone", kind: "pay_later", amountMinor: 50_000, currency: "USD", category: "other", nextDueDate: daysAgo(3), active: true },
      ] as const,
      [
        "recurringFees/gym",
        { name: "Gym", amountMinor: 1_200_000, currency: "USD", category: "other", cadence: "yearly", active: false },
      ] as const,
    ].map(([path, seed]) => seedUserDocument(uid, path, seed)),
  );
}

/** A cash wallet, a debt and an investment, beside the account in `seedMoney`. */
export async function seedWealth(uid: string, name = "Vanguard S&P 500"): Promise<void> {
  await Promise.all([
    seedUserDocument(uid, "accounts/default-cash-wallet", {
      name: "Cash Wallet",
      type: "cash",
      cardBrand: "wallet",
      isDefaultCashWallet: true,
      balanceMinor: 20_000,
      currency: "USD",
    }),
    seedUserDocument(uid, "accounts/card", {
      name: "Credit card",
      type: "credit",
      cardBrand: "other",
      balanceMinor: -15_000,
      currency: "USD",
    }),
    seedUserDocument(uid, "portfolio/voo", { ticker: "VOO", name, category: "etf", shares: 2 }),
  ]);
}

/** The budget in `seedMoney` with four limits: one passed, and three with some left. */
export async function seedBudgetLimits(uid: string, category = "health"): Promise<void> {
  await seedUserDocument(uid, "budgets/current", {
    name: "This month",
    mode: "allowance",
    amountMinor: 3_000_000,
    currency: "USD",
    startDate: daysAgo(3),
    endDate: daysAgo(-10),
    active: true,
    categoryBudgetsMinor: {
      transport: 200_000,
      food: 200_000,
      bills: 1_500_000,
      [category]: 10_000,
    },
  });
}
