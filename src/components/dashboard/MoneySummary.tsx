import clsx from "clsx";

import OpenLink, { FirstStep } from "@/components/dashboard/OpenLink";
import Card from "@/components/ui/Card";
import type { ExpenseDoc, Profile } from "@/lib/db/types";
import { displayCategory } from "@/lib/money/categories";
import { isTransfer } from "@/lib/money/transfers";

const DEFAULT_CURRENCY = "PHP";

function formatMoney(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(0)} ${currency}`;
  }
}

/** Money in and out this month, and the budget closest to its limit. */
export default function MoneySummary({
  expenses,
  profile,
}: {
  /** This month's entries. */
  expenses: ExpenseDoc[];
  profile: Profile;
}) {
  const entries = expenses.filter((entry) => !isTransfer(entry));
  let currency = profile.currency ?? DEFAULT_CURRENCY;
  let income = 0;
  let spent = 0;
  const spentByCategory = new Map<string, number>();
  for (const entry of entries) {
    currency = entry.currency || currency;
    if (entry.kind === "income") {
      income += entry.amountMinor;
    } else {
      spent += entry.amountMinor;
      spentByCategory.set(
        entry.category,
        (spentByCategory.get(entry.category) ?? 0) + entry.amountMinor,
      );
    }
  }

  const [tightest] = Object.entries(profile.budgets ?? {})
    .flatMap(([category, budget]) =>
      budget && budget > 0
        ? [{ category, percent: ((spentByCategory.get(category) ?? 0) / budget) * 100 }]
        : [],
    )
    .filter(({ percent }) => percent >= 80)
    .sort((a, b) => b.percent - a.percent);

  return (
    <Card id="finances" title="Finances" action={<OpenLink href="/money" name="finances" />}>
      {entries.length === 0 ? (
        <FirstStep href="/money" action="Add an entry">
          Nothing in or out this month yet.
        </FirstStep>
      ) : (
        <>
          <p className="text-sm text-neutral-400">This month</p>
          <dl className="mt-1 divide-y divide-white/10 text-sm tabular-nums">
            <MoneyRow label="In" value={formatMoney(income, currency)} isIncome={income > 0} />
            <MoneyRow label="Out" value={formatMoney(spent, currency)} />
            <MoneyRow label="Net" value={formatMoney(income - spent, currency)} />
          </dl>
        </>
      )}
      {tightest ? (
        <p
          className={clsx(
            "mt-2 text-sm",
            tightest.percent > 100 ? "text-rose-300" : "text-amber-200",
          )}
        >
          {tightest.percent > 100 ? "Over budget" : "Near budget"}:{" "}
          {displayCategory(tightest.category)}, {Math.round(tightest.percent)}% used
        </p>
      ) : null}
    </Card>
  );
}

function MoneyRow({
  label,
  value,
  isIncome = false,
}: {
  label: string;
  value: string;
  isIncome?: boolean;
}) {
  return (
    <div className="flex justify-between gap-3 py-2.5">
      <dt className="text-neutral-100">{label}</dt>
      <dd className={isIncome ? "text-emerald-300" : "text-neutral-100"}>{value}</dd>
    </div>
  );
}
