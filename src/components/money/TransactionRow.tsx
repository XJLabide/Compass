import { format, isValid, parseISO } from "date-fns";
import { ArrowDownRight, ArrowUpRight, Pencil, Trash2 } from "lucide-react";

import type { ExpenseDoc } from "@/lib/db/types";
import { displayCategory } from "@/lib/money/categories";
import { formatCurrencyAmount } from "@/lib/money/currency";

export type TransactionRowData = { id: string; data: ExpenseDoc };

function formatTransactionDate(localDate: string): string {
  const date = parseISO(localDate);
  return isValid(date) ? format(date, "MMM d, yyyy") : localDate;
}

interface TransactionRowProps {
  row: TransactionRowData;
  fallbackCurrency: string;
  hideAmounts: boolean;
  onEdit?: (row: TransactionRowData) => void;
  onDelete?: (row: TransactionRowData) => void;
}

export default function TransactionRow({
  row,
  fallbackCurrency,
  hideAmounts,
  onEdit,
  onDelete,
}: TransactionRowProps) {
  const isIncome = row.data.kind === "income";

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-neutral-900/30 px-3 py-3 transition-colors hover:border-neutral-700">
      <div className="flex min-w-0 items-start gap-2.5">
        <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center text-muted">
          {isIncome ? <ArrowDownRight className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-neutral-100">
            {displayCategory(row.data.category)}
          </p>
          {row.data.note ? (
            <p className="mt-0.5 truncate text-sm text-neutral-300" title={row.data.note}>
              {row.data.note}
            </p>
          ) : null}
          <p className="mt-1 text-xs text-muted">
            {isIncome ? "Income" : "Expense"} · {formatTransactionDate(row.data.localDate)}
          </p>
          {row.data.accountName ? (
            <p className="mt-0.5 truncate text-xs text-muted" title={row.data.accountName}>
              {isIncome ? "Into " : "From "}{row.data.accountName}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <span
          className={`whitespace-nowrap text-right text-sm font-semibold tabular-nums ${
            isIncome ? "text-emerald-400" : "text-neutral-100"
          }`}
        >
          {isIncome ? "+" : "-"}
          {formatCurrencyAmount(
            row.data.amountMinor / 100,
            row.data.currency || fallbackCurrency,
            2,
            hideAmounts,
          )}
        </span>
        {onEdit ? (
          <button
            type="button"
            onClick={() => onEdit(row)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-neutral-800 hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-9 sm:w-9"
            title="Edit transaction"
            aria-label={`Edit ${displayCategory(row.data.category)} transaction`}
          >
            <Pencil aria-hidden="true" className="h-4 w-4" />
          </button>
        ) : null}
        {onDelete ? (
          <button
            type="button"
            onClick={() => onDelete(row)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-neutral-800 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-9 sm:w-9"
            title="Delete transaction"
            aria-label={`Delete ${displayCategory(row.data.category)} transaction`}
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
