import { format, isValid, parseISO } from "date-fns";
import { ArrowDownRight, ArrowLeftRight, ArrowUpRight, Pencil, Trash2 } from "lucide-react";

import type { ExpenseDoc } from "@/lib/db/types";
import { displayCategory } from "@/lib/money/categories";
import { formatCurrencyAmount } from "@/lib/money/currency";
import { isTransfer, transferRoute } from "@/lib/money/transfers";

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
  const isTransferRow = isTransfer(row.data);
  const accountLine = isTransferRow
    ? transferRoute(row.data)
    : row.data.accountName
      ? `${isIncome ? "Into" : "From"} ${row.data.accountName}`
      : null;

  return (
    <div className="rounded-lg border border-border/60 bg-neutral-900/30 px-3 py-3 transition-colors hover:border-neutral-700 sm:flex sm:items-center sm:justify-between sm:gap-3">
      <div className="flex min-w-0 items-start gap-2.5 sm:flex-1">
        <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center text-muted">
          {isTransferRow ? (
            <ArrowLeftRight className="h-4 w-4" />
          ) : isIncome ? (
            <ArrowDownRight className="h-4 w-4" />
          ) : (
            <ArrowUpRight className="h-4 w-4" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold text-neutral-100 sm:truncate">
            {displayCategory(row.data.category)}
          </p>
          {row.data.note ? (
            <p className="mt-0.5 break-words text-sm text-neutral-300 sm:truncate" title={row.data.note}>
              {row.data.note}
            </p>
          ) : null}
          <p className="mt-1 text-xs text-muted">
            {isTransferRow ? null : isIncome ? "Income · " : "Expense · "}{formatTransactionDate(row.data.localDate)}
          </p>
          {accountLine ? (
            <p className="mt-0.5 break-words text-xs text-muted sm:truncate" title={accountLine}>
              {accountLine}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-2 flex items-center gap-1 pl-7 sm:mt-0 sm:shrink-0 sm:gap-2 sm:pl-0">
        <span
          className={`whitespace-nowrap text-right text-sm font-semibold tabular-nums ${
            isIncome ? "text-emerald-400" : "text-neutral-100"
          }`}
        >
          {isTransferRow ? null : isIncome ? "+" : "-"}
          {formatCurrencyAmount(
            row.data.amountMinor / 100,
            row.data.currency || fallbackCurrency,
            2,
            hideAmounts,
          )}
        </span>
        {(onEdit || onDelete) ? (
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:ml-0 sm:gap-2">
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
        ) : null}
      </div>
    </div>
  );
}
