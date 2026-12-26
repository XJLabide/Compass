import Link from "next/link";

import { FINANCE_HERO_BACKGROUND_STYLE } from "@/components/money/financeHeroStyles";
import type { DailyDoc, ExpenseDoc, LocalDate, Profile } from "@/lib/db/types";
import { formatMinorMoney } from "@/lib/money/currency";
import {
  BLUE_HERO_BACKGROUND_STYLE,
  BLUE_HERO_BASE_CLASS,
} from "@/lib/ui/heroStyles";

const TILE_CLASS =
  "flex min-h-24 min-w-0 flex-col rounded-2xl p-4 text-white transition-[filter] hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const VALUE_CLASS =
  "mt-auto break-words text-lg font-semibold tracking-tight tabular-nums";

/** Spending per currency, the reporting currency first. */
function spentByCurrency(
  expenses: readonly ExpenseDoc[],
  reportingCurrency: string,
): [string, number][] {
  const totals = new Map<string, number>();
  for (const { kind, currency, amountMinor } of expenses) {
    if (kind !== "expense") continue;
    const key = currency || reportingCurrency;
    totals.set(key, (totals.get(key) ?? 0) + amountMinor);
  }
  return [...totals].sort(
    ([a], [b]) =>
      Number(b === reportingCurrency) - Number(a === reportingCurrency) ||
      a.localeCompare(b),
  );
}

/** Two small tiles that point to Nutrition and Finances. */
export default function AreaTiles({
  daily,
  expenses,
  profile,
  date,
  isPastDay,
}: {
  /** Undefined or null values are still loading. */
  daily: DailyDoc | null | undefined;
  expenses: readonly ExpenseDoc[] | null;
  profile: Profile;
  date: LocalDate;
  isPastDay: boolean;
}) {
  const calories = daily?.calories ?? 0;
  const target = profile.calorieTargetKcal ?? 0;
  const spent = spentByCurrency(expenses ?? [], profile.currency ?? "PHP");
  const daySuffix = isPastDay ? "" : " today";

  return (
    <div className="grid grid-cols-2 gap-3">
      <Link
        href={isPastDay ? `/nutrition?date=${date}` : "/nutrition"}
        style={BLUE_HERO_BACKGROUND_STYLE}
        className={`${BLUE_HERO_BASE_CLASS} ${TILE_CLASS}`}
      >
        <span className="text-sm font-semibold">Nutrition</span>
        {daily === undefined ? null : calories > 0 ? (
          <>
            <span className={VALUE_CLASS}>{calories.toLocaleString()} kcal</span>
            <span className="text-sm text-[#c1d2da]">
              {target > 0 ? `of ${target.toLocaleString()} logged` : `logged${daySuffix}`}
            </span>
          </>
        ) : (
          <span className="mt-auto text-sm text-[#c1d2da]">
            {isPastDay ? "No food logged" : "Log food"}
          </span>
        )}
      </Link>
      <Link
        href="/money"
        style={FINANCE_HERO_BACKGROUND_STYLE}
        className={`relative isolate overflow-hidden bg-[#0b3328] ${TILE_CLASS}`}
      >
        <span className="text-sm font-semibold">Finances</span>
        {expenses === null ? null : spent.length > 0 ? (
          <>
            <span className={VALUE_CLASS}>
              {spent
                .map(([currency, amount]) => formatMinorMoney(amount, currency))
                .join(" + ")}
            </span>
            <span className="text-sm text-[#c8ded4]">spent{daySuffix}</span>
          </>
        ) : (
          <span className="mt-auto text-sm text-[#c8ded4]">Nothing spent{daySuffix}</span>
        )}
      </Link>
    </div>
  );
}
