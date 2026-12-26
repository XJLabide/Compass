import { deleteField } from "firebase/firestore";

import type { AccountBalanceDoc, ExpenseDoc } from "@/lib/db/types";
import { convertMinorAmount } from "@/lib/money/accountBalanceLedger";

export type TransferAccount = { id: string; data: AccountBalanceDoc };

/** The accounts chosen on each side of a transfer. An empty string means not chosen yet. */
export type TransferSelection = { fromId: string; toId: string };

type TransferFields = Required<
  Pick<
    ExpenseDoc,
    | "accountId"
    | "accountName"
    | "accountBalanceDeltaMinor"
    | "accountBalanceCurrency"
    | "toAccountId"
    | "toAccountName"
    | "toAccountBalanceDeltaMinor"
    | "toAccountBalanceCurrency"
  >
> & { kind: "transfer"; category: "cash-withdrawal" | "transfer" };

/** Transfers move money between the user's own accounts, so no total may count them. */
export function isTransfer(entry: Pick<ExpenseDoc, "kind">): boolean {
  return entry.kind === "transfer";
}

/** True when the account is the source or the destination of the entry. */
export function involvesAccount(entry: ExpenseDoc, accountId: string): boolean {
  return entry.accountId === accountId || (isTransfer(entry) && entry.toAccountId === accountId);
}

export function isCashWithdrawal(
  from: AccountBalanceDoc | undefined,
  to: AccountBalanceDoc | undefined,
): boolean {
  return Boolean(from && to && to.type === "cash" && from.type !== "cash");
}

/** "BPI to Cash Wallet", using the names saved with the entry. */
export function transferRoute(
  entry: Pick<ExpenseDoc, "accountName" | "toAccountName">,
): string {
  return `${entry.accountName || "Unknown account"} to ${entry.toAccountName || "unknown account"}`;
}

/**
 * Fill the sides that are not chosen yet: money leaves the first non-cash
 * account and lands in the default cash wallet. A side whose account has been
 * deleted keeps its id, so the form asks for an account instead of silently
 * picking another one.
 */
export function fillTransferSelection(
  accounts: TransferAccount[],
  selection: TransferSelection,
): TransferSelection {
  let { fromId, toId } = selection;
  if (toId === fromId) toId = "";

  const pick = (
    excludedId: string,
    preferences: Array<(account: TransferAccount) => boolean>,
  ): string => {
    const candidates = accounts.filter((account) => account.id !== excludedId);
    for (const matches of preferences) {
      const match = candidates.find(matches);
      if (match) return match.id;
    }
    return "";
  };

  if (!fromId) {
    fromId = pick(toId, [
      (account) => account.data.type !== "cash",
      (account) => !account.data.isDefaultCashWallet,
      () => true,
    ]);
  }
  if (!toId) {
    toId = pick(fromId, [
      (account) => Boolean(account.data.isDefaultCashWallet),
      (account) => account.data.type === "cash",
      () => true,
    ]);
  }
  return { fromId, toId };
}

/** Everything a transfer document needs beyond amount, date, note, and timestamps. */
export async function buildTransferFields({
  amountMinor,
  currency,
  from,
  to,
}: {
  amountMinor: number;
  currency: string;
  from: TransferAccount;
  to: TransferAccount;
}): Promise<TransferFields> {
  if (from.id === to.id) {
    throw new Error("Choose two different accounts for this transfer.");
  }
  const fromCurrency = from.data.currency || currency;
  const toCurrency = to.data.currency || currency;
  const [sentMinor, receivedMinor] = await Promise.all([
    convertMinorAmount(amountMinor, currency, fromCurrency),
    convertMinorAmount(amountMinor, currency, toCurrency),
  ]);
  if (sentMinor <= 0 || receivedMinor <= 0) {
    throw new Error("This amount is too small to transfer.");
  }

  return {
    kind: "transfer",
    category: isCashWithdrawal(from.data, to.data) ? "cash-withdrawal" : "transfer",
    accountId: from.id,
    accountName: from.data.name,
    accountBalanceDeltaMinor: -sentMinor,
    accountBalanceCurrency: fromCurrency,
    toAccountId: to.id,
    toAccountName: to.data.name,
    toAccountBalanceDeltaMinor: receivedMinor,
    toAccountBalanceCurrency: toCurrency,
  };
}

/**
 * Updates merge into the saved document, so an update that turns a transfer
 * into an expense or income must remove the destination side explicitly.
 */
export function removeTransferFields() {
  return {
    toAccountId: deleteField(),
    toAccountName: deleteField(),
    toAccountBalanceDeltaMinor: deleteField(),
    toAccountBalanceCurrency: deleteField(),
  };
}
