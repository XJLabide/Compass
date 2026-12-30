import { Pencil, Trash2 } from "lucide-react";

import RowMenu from "@/components/ui/RowMenu";
import type { ExpenseDoc, LocalDate } from "@/lib/db/types";
import { displayCategory } from "@/lib/money/categories";
import { formatMinorMoney } from "@/lib/money/currency";
import { isTransfer, transferRoute } from "@/lib/money/transfers";
import { daysBetween, monthDay } from "@/lib/today/dates";

export type TransactionRowData = { id: string; data: ExpenseDoc };

/** "today", "Dec 26", or "Dec 26, 2025" in another year. */
function whenLabel(date: LocalDate, today: LocalDate): string {
  const daysAgo = daysBetween(date, today);
  if (daysAgo === 0) return "today";
  if (daysAgo === 1) return "yesterday";
  const year = date.slice(0, 4);
  return year === today.slice(0, 4) ? monthDay(date) : `${monthDay(date)}, ${year}`;
}

/** One entry in a list of transactions. */
export default function TransactionRow({
  row,
  today,
  fallbackCurrency,
  hideAmounts,
  onEdit,
  onDelete,
}: {
  row: TransactionRowData;
  today: LocalDate;
  fallbackCurrency: string;
  hideAmounts: boolean;
  onEdit: (row: TransactionRowData) => void;
  onDelete: (row: TransactionRowData) => void;
}) {
  const { data } = row;
  const category = displayCategory(data.category);
  const title = data.note || category;
  const isIncome = data.kind === "income";
  const details = [
    data.note ? category : null,
    whenLabel(data.localDate, today),
    isTransfer(data) ? transferRoute(data) : data.accountName,
  ].filter(Boolean);

  return (
    <li className="flex items-center gap-1 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 break-words text-neutral-100">{title}</p>
        <p className="break-words text-neutral-400 first-letter:uppercase">{details.join(" · ")}</p>
      </div>
      <span
        className={`shrink-0 pl-2 tabular-nums ${isIncome ? "text-emerald-300" : "text-neutral-100"}`}
      >
        <span className="sr-only">
          {isIncome ? "Income " : isTransfer(data) ? "Transfer " : "Expense "}
        </span>
        {isIncome ? "+" : null}
        {formatMinorMoney(data.amountMinor, data.currency || fallbackCurrency, hideAmounts)}
      </span>
      <div className="-mr-2">
        <RowMenu
          name={title}
          actions={[
            { label: "Edit", Icon: Pencil, onSelect: () => onEdit(row), opensDialog: true },
            { label: "Delete", Icon: Trash2, onSelect: () => onDelete(row), danger: true },
          ]}
        />
      </div>
    </li>
  );
}
