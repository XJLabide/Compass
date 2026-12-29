"use client";

import ChoiceGroup from "@/components/ui/ChoiceGroup";
import { SelectField, TextField } from "@/components/ui/Field";
import type { ExpenseDoc } from "@/lib/db/types";
import { displayCategory } from "@/lib/money/categories";
import type { TransferAccount, TransferSelection } from "@/lib/money/transfers";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import TransferFields from "./TransferFields";

const KINDS = [
  { id: "expense", label: "Expense" },
  { id: "income", label: "Income" },
  { id: "transfer", label: "Transfer" },
] as const;

export interface EntryDraft {
  kind: ExpenseDoc["kind"];
  /** As typed, in major units. */
  amount: string;
  date: string;
  note: string;
  category: string;
  accountId: string;
  transfer: TransferSelection;
}

/**
 * The fields of an expense, income or transfer, for a new entry and for
 * editing a saved one. It holds no state and does no arithmetic: the page
 * that owns the entry saves it.
 */
export default function EntryFields({
  idPrefix,
  draft,
  onKindChange,
  onChange,
  currency,
  categoryOptions,
  accounts,
  accountsUnavailable,
  original = null,
  hideAmounts,
  needsSecondAccount = false,
  onOpenAccounts,
}: {
  idPrefix: string;
  draft: EntryDraft;
  /** Separate, because changing the type also moves the chosen account. */
  onKindChange: (kind: ExpenseDoc["kind"]) => void;
  onChange: (change: Partial<Omit<EntryDraft, "kind">>) => void;
  currency: string;
  categoryOptions: { id: string; label: string }[];
  /** Null while accounts are still loading. */
  accounts: TransferAccount[] | null;
  accountsUnavailable: boolean;
  /** The saved entry being edited. */
  original?: ExpenseDoc | null;
  hideAmounts: boolean;
  /** A transfer is chosen, but there is only one account. */
  needsSecondAccount?: boolean;
  onOpenAccounts?: () => void;
}) {
  const { kind, amount, date, note, category, accountId, transfer } = draft;
  const isTransfer = kind === "transfer";

  return (
    <div className="space-y-4">
      <ChoiceGroup label="Type" options={KINDS} value={kind} onChange={onKindChange} />
      {needsSecondAccount ? (
        <div className="space-y-3">
          <p className="text-sm text-neutral-300">
            A transfer needs two accounts. Add a bank, e-wallet or cash account first.
          </p>
          <button type="button" onClick={onOpenAccounts} className={CARD_BUTTON_CLASS}>
            Open Accounts
          </button>
        </div>
      ) : (
        <>
          <TextField
            id={`${idPrefix}-amount`}
            label="Amount"
            unit={currency}
            type="number"
            inputMode="decimal"
            step="any"
            required
            placeholder="0.00"
            className="tabular-nums"
            value={amount}
            onChange={(event) => onChange({ amount: event.target.value })}
          />
          {isTransfer ? (
            <TransferFields
              idPrefix={idPrefix}
              accounts={accounts}
              accountsUnavailable={accountsUnavailable}
              selection={transfer}
              onChange={(next) => onChange({ transfer: next })}
              amount={amount}
              currency={currency}
              original={original}
              hideAmounts={hideAmounts}
            />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <SelectField
                id={`${idPrefix}-category`}
                label="Category"
                value={category}
                onChange={(event) => onChange({ category: event.target.value })}
              >
                {categoryOptions.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
                {category && !categoryOptions.some(({ id }) => id === category) ? (
                  <option value={category}>{displayCategory(category)} (existing)</option>
                ) : null}
              </SelectField>
              <SelectField
                id={`${idPrefix}-account`}
                label={kind === "expense" ? "Paid from" : "Paid into"}
                required
                value={accountId}
                onChange={(event) => onChange({ accountId: event.target.value })}
                disabled={!accounts || accounts.length === 0 || accountsUnavailable}
              >
                <option value="" disabled>
                  {!accounts
                    ? "Loading accounts..."
                    : accountsUnavailable
                      ? "Accounts unavailable"
                      : accounts.length === 0
                        ? "Add an account first"
                        : "Choose an account"}
                </option>
                {accounts?.map(({ id, data }) => (
                  <option key={id} value={id}>
                    {data.name}
                  </option>
                ))}
              </SelectField>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <TextField
              id={`${idPrefix}-date`}
              label="Date"
              type="date"
              required
              className="cashflow-date-input [color-scheme:dark]"
              value={date}
              onChange={(event) => onChange({ date: event.target.value })}
            />
            <TextField
              id={`${idPrefix}-note`}
              label="Note"
              placeholder="Optional note"
              value={note}
              onChange={(event) => onChange({ note: event.target.value })}
            />
          </div>
        </>
      )}
    </div>
  );
}
