import { ArrowLeftRight, ArrowRight, ArrowUpDown } from "lucide-react";
import clsx from "clsx";

import type { ExpenseDoc } from "@/lib/db/types";
import { accountBalanceEffect } from "@/lib/money/accountBalanceLedger";
import { formatMinorMoney } from "@/lib/money/currency";
import type { TransferAccount, TransferSelection } from "@/lib/money/transfers";

interface TransferFieldsProps {
  idPrefix: string;
  /** Null while accounts are still loading. */
  accounts: TransferAccount[] | null;
  accountsUnavailable: boolean;
  selection: TransferSelection;
  onChange: (selection: TransferSelection) => void;
  /** The amount as typed, in major units of `currency`. */
  amount: string;
  currency: string;
  /** The saved entry being edited. Its effect is reversed before the new one is shown. */
  original?: ExpenseDoc | null;
  hideAmounts: boolean;
  labelClassName: string;
  selectClassName: string;
}

/** From and To accounts for a transfer, with what the typed amount does to each balance. */
export default function TransferFields({
  idPrefix,
  accounts,
  accountsUnavailable,
  selection,
  onChange,
  amount,
  currency,
  original = null,
  hideAmounts,
  labelClassName,
  selectClassName,
}: TransferFieldsProps) {
  const { fromId, toId } = selection;
  const from = accounts?.find((account) => account.id === fromId);
  const to = accounts?.find((account) => account.id === toId);
  const parsedAmount = Number.parseFloat(amount);
  const amountMinor =
    Number.isFinite(parsedAmount) && parsedAmount > 0 ? Math.round(parsedAmount * 100) : null;

  const accountCurrency = (account: TransferAccount) => account.data.currency || currency;
  const needsConversion = (account: TransferAccount) =>
    accountCurrency(account).toUpperCase() !== currency.toUpperCase();
  const balanceAfter = (account: TransferAccount, direction: -1 | 1): number | null =>
    amountMinor === null || needsConversion(account)
      ? null
      : account.data.balanceMinor -
        accountBalanceEffect(original, account.id) +
        direction * amountMinor;

  const sides = [
    ...(from ? [{ account: from, after: balanceAfter(from, -1) }] : []),
    ...(to ? [{ account: to, after: balanceAfter(to, 1) }] : []),
  ];
  const convertedCurrencies = [
    ...new Set(
      sides.filter(({ account }) => needsConversion(account)).map(({ account }) => accountCurrency(account)),
    ),
  ];
  const fromAfter = from ? balanceAfter(from, -1) : null;
  const overdrawn = from && from.data.type !== "credit" && fromAfter !== null && fromAfter < 0;

  const swap = () => onChange({ fromId: toId, toId: fromId });
  // Picking the account already on the other side swaps the two.
  const chooseFrom = (id: string) => (id === toId ? swap() : onChange({ fromId: id, toId }));
  const chooseTo = (id: string) => (id === fromId ? swap() : onChange({ fromId, toId: id }));

  const renderSelect = (side: "from" | "to") => {
    const id = `${idPrefix}-${side}`;
    const selected = side === "from" ? from : to;
    return (
      <>
        <label htmlFor={id} className={clsx("block", labelClassName)}>
          {side === "from" ? "From" : "To"}
        </label>
        <select
          id={id}
          required
          value={selected?.id ?? ""}
          onChange={(event) => (side === "from" ? chooseFrom : chooseTo)(event.target.value)}
          disabled={!accounts || accountsUnavailable}
          className={clsx("mt-1.5 h-11 w-full disabled:cursor-not-allowed disabled:opacity-60", selectClassName)}
        >
          <option value="" disabled>
            {accountsUnavailable
              ? "Accounts unavailable"
              : accounts
                ? "Choose an account"
                : "Loading accounts..."}
          </option>
          {accounts?.map((account) => (
            <option key={account.id} value={account.id}>
              {account.data.name}
              {account.data.isDefaultCashWallet ? " · Default" : ""}
              {" · " + (account.data.type === "cash" ? "Cash" : account.data.type)}
            </option>
          ))}
        </select>
      </>
    );
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_2.75rem] gap-x-2 gap-y-4 sm:grid-cols-[minmax(0,1fr)_2.75rem_minmax(0,1fr)]">
        <div className="col-start-1 row-start-1 min-w-0">{renderSelect("from")}</div>
        <button
          type="button"
          onClick={swap}
          disabled={!from || !to || accountsUnavailable}
          aria-label="Swap accounts"
          title="Swap accounts"
          className="col-start-2 row-span-2 row-start-1 flex h-11 w-11 items-center justify-center self-center rounded-lg text-muted transition-colors hover:bg-neutral-800 hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60 sm:row-span-1 sm:self-end"
        >
          <ArrowUpDown aria-hidden="true" className="h-4 w-4 sm:hidden" />
          <ArrowLeftRight aria-hidden="true" className="hidden h-4 w-4 sm:block" />
        </button>
        <div className="col-start-1 row-start-2 min-w-0 sm:col-start-3 sm:row-start-1">
          {renderSelect("to")}
        </div>
      </div>

      {sides.length > 0 ? (
        <dl
          aria-label="Account balances"
          className="divide-y divide-border rounded-lg border border-border px-3 text-sm"
        >
          {sides.map(({ account, after }) => (
            <div key={account.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
              <dt className="min-w-0 break-words text-neutral-300">{account.data.name}</dt>
              <dd className="ml-auto flex flex-wrap items-center justify-end gap-x-2 tabular-nums">
                <span className={after === null || hideAmounts ? "text-neutral-100" : "text-muted"}>
                  {formatMinorMoney(account.data.balanceMinor, accountCurrency(account), hideAmounts)}
                </span>
                {after !== null && !hideAmounts ? (
                  <>
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 text-muted" />
                    <span className="sr-only">becomes</span>
                    <span className="font-semibold text-neutral-100">
                      {formatMinorMoney(after, accountCurrency(account))}
                    </span>
                  </>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {overdrawn ? (
        <p role="status" className="text-sm text-amber-200">
          This takes {from.data.name} below zero. You can still save it.
        </p>
      ) : null}
      {convertedCurrencies.length > 0 ? (
        <p className="text-xs text-muted">
          The amount converts to {convertedCurrencies.join(" and ")} at the current exchange rate when you save.
        </p>
      ) : null}
      <p className="text-xs text-muted">Transfers don&apos;t count as spending or income.</p>
    </div>
  );
}
