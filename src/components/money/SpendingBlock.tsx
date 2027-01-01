import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import type { BudgetDoc } from "@/lib/db/types";
import { displayCategory } from "@/lib/money/categories";
import { formatMinorMoney } from "@/lib/money/currency";
import type { LimitLeft } from "@/lib/money/limits";
import { monthDay } from "@/lib/today/dates";
import { GREEN_PRIMARY_BUTTON_CLASS, GREEN_QUIET_BUTTON_CLASS } from "./financeHeroStyles";

/** Limits listed in the block. The Budget tab has them all. */
const MAX_LIMITS = 3;

/** What is left of the budget for this period, and of the limits closest to running out. */
export default function SpendingBlock({
  budget,
  spentMinor,
  limits = [],
  currency,
  hideAmounts,
  notice,
  canStartFresh,
  onOpenLimits,
  onEditBudget,
  onStartFresh,
}: {
  budget: BudgetDoc;
  spentMinor: number;
  /** Category limits, the one closest to running out first. */
  limits?: LimitLeft[];
  currency: string;
  hideAmounts: boolean;
  notice: string | null;
  canStartFresh: boolean;
  onOpenLimits: () => void;
  onEditBudget: () => void;
  onStartFresh: () => void;
}) {
  const money = (minor: number) => formatMinorMoney(minor, currency, hideAmounts);
  const { amountMinor, mode, startDate, endDate } = budget;
  const leftMinor = amountMinor - spentMinor;
  const isOver = leftMinor < 0;
  const spentPercent =
    amountMinor > 0 ? Math.min(100, Math.round((spentMinor / amountMinor) * 100)) : 0;
  const summary = `${money(spentMinor)} of ${money(amountMinor)} spent`;

  return (
    <Block labelledBy="spending-heading" tone="green">
      <h2 id="spending-heading" className="text-base font-semibold">
        {isOver ? "Over budget by" : "Left to spend"}
      </h2>
      <p
        className={`mt-1 break-words text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl ${
          isOver ? "text-rose-300" : "text-white"
        }`}
      >
        {money(Math.abs(leftMinor))}
      </p>
      <p className="mt-2 text-sm text-[#c8ded4]">{summary}</p>
      <p className="text-sm text-[#c8ded4]">
        {mode === "monthly" ? "Monthly" : "Allowance"}, {monthDay(startDate)} to{" "}
        {monthDay(endDate)}
      </p>
      <div
        role="progressbar"
        aria-label="Budget spent"
        aria-valuemin={0}
        aria-valuemax={amountMinor}
        aria-valuenow={Math.min(spentMinor, amountMinor)}
        aria-valuetext={hideAmounts ? "Hidden" : summary}
        className="mt-5 h-2 overflow-hidden rounded-full bg-[#164736]"
      >
        <div
          className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${
            isOver ? "bg-rose-400" : "bg-[#78d9a8]"
          }`}
          style={{ width: `${spentPercent}%` }}
        />
      </div>
      {limits.length > 0 ? (
        <ul aria-label="Category limits" className="mt-3 divide-y divide-white/15">
          {limits.slice(0, MAX_LIMITS).map(({ categoryId, leftMinor }) => (
            <li key={categoryId}>
              <button
                type="button"
                onClick={onOpenLimits}
                className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                <span className="line-clamp-2 min-w-0 break-words">
                  {displayCategory(categoryId)}
                </span>
                <span
                  className={`shrink-0 tabular-nums ${leftMinor < 0 ? "text-rose-200" : "text-[#c8ded4]"}`}
                >
                  {money(Math.abs(leftMinor))} {leftMinor < 0 ? "over" : "left"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {notice ? (
        <p role="status" className="mt-4 text-sm font-medium">
          {notice}
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" onClick={onEditBudget} className={GREEN_PRIMARY_BUTTON_CLASS}>
          Edit budget
        </button>
        <button
          type="button"
          onClick={onStartFresh}
          disabled={!canStartFresh}
          className={GREEN_QUIET_BUTTON_CLASS}
        >
          Start fresh
        </button>
      </div>
    </Block>
  );
}

export function NoBudgetBlock({ onCreate }: { onCreate: () => void }) {
  return (
    <Block labelledBy="spending-heading" tone="green">
      <h2 id="spending-heading" className={BLOCK_STATEMENT_CLASS}>
        Set a budget to see what you have left
      </h2>
      <p className="mt-2 text-sm text-[#c8ded4]">
        A rough number is fine. You can log income and expenses without one.
      </p>
      <button
        type="button"
        onClick={onCreate}
        className={`${GREEN_PRIMARY_BUTTON_CLASS} mt-5`}
      >
        Create budget
      </button>
    </Block>
  );
}
