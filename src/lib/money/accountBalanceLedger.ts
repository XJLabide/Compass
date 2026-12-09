import {
  increment,
  serverTimestamp,
  type Firestore,
  type WriteBatch,
} from "firebase/firestore";

import { accountPath } from "@/lib/db/paths";
import type { ExpenseDoc } from "@/lib/db/types";

type FxResponse = { usdRates?: Record<string, number> };

let cachedUsdRates: Record<string, number> | null = null;
let cachedUsdRatesAt = 0;
const FX_CACHE_TTL_MS = 15 * 60 * 1000;

async function getUsdRates(): Promise<Record<string, number>> {
  if (cachedUsdRates && Date.now() - cachedUsdRatesAt < FX_CACHE_TTL_MS) {
    return cachedUsdRates;
  }

  const response = await fetch("/api/finance/quote", { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Exchange rates are unavailable. Try again when online.");
  }
  const data = (await response.json()) as FxResponse;
  const rates = data.usdRates;
  if (!rates || !Number.isFinite(rates.USD ?? 1)) {
    throw new Error("Exchange rates are unavailable. Try again when online.");
  }

  cachedUsdRates = { USD: 1, ...rates };
  cachedUsdRatesAt = Date.now();
  return cachedUsdRates;
}

export async function convertMinorAmount(
  amountMinor: number,
  sourceCurrency: string,
  targetCurrency: string,
): Promise<number> {
  const source = sourceCurrency.trim().toUpperCase();
  const target = targetCurrency.trim().toUpperCase();
  if (!source || !target || !Number.isFinite(amountMinor)) {
    throw new Error("A valid currency is required.");
  }
  if (source === target) return amountMinor;

  const rates = await getUsdRates();
  const sourcePerUsd = source === "USD" ? 1 : rates[source];
  const targetPerUsd = target === "USD" ? 1 : rates[target];
  if (
    !Number.isFinite(sourcePerUsd) ||
    !Number.isFinite(targetPerUsd) ||
    sourcePerUsd <= 0 ||
    targetPerUsd <= 0
  ) {
    throw new Error("Exchange rates are unavailable for the selected account.");
  }

  return Math.round((amountMinor / sourcePerUsd) * targetPerUsd);
}

function signedBalanceEffect(entry: ExpenseDoc | null): number {
  if (!entry?.accountId) return 0;
  if (typeof entry.accountBalanceDeltaMinor === "number") {
    return entry.accountBalanceDeltaMinor;
  }
  return entry.kind === "income" ? entry.amountMinor : -entry.amountMinor;
}

export function stageAccountBalanceChange(
  batch: WriteBatch,
  uid: string,
  previous: ExpenseDoc | null,
  next: ExpenseDoc | null,
  availableAccountIds: ReadonlySet<string>,
  db?: Firestore,
): void {
  const deltas = new Map<string, number>();
  const addEffect = (entry: ExpenseDoc | null, multiplier: -1 | 1) => {
    if (!entry?.accountId || !availableAccountIds.has(entry.accountId)) return;
    const delta = signedBalanceEffect(entry) * multiplier;
    deltas.set(entry.accountId, (deltas.get(entry.accountId) ?? 0) + delta);
  };

  addEffect(previous, -1);
  addEffect(next, 1);

  for (const [accountId, delta] of deltas) {
    if (delta === 0) continue;
    batch.update(accountPath(uid, accountId, db), {
      balanceMinor: increment(delta),
      updatedAt: serverTimestamp(),
    });
  }
}
