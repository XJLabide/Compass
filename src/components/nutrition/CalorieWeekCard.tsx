import Link from "next/link";
import clsx from "clsx";

import Card, { CARD_LINK_CLASS } from "@/components/ui/Card";
import type { LocalDate } from "@/lib/db/types";
import { wholeNumber } from "@/lib/nutrition/meals";
import type { DayCalories } from "@/lib/nutrition/week";
import { longDate, monthDay, shortDate } from "@/lib/today/dates";

/** A bar for each of the last seven days. Tapping one opens that day. */
export default function CalorieWeekCard({
  days,
  average,
  target,
  date,
  isToday,
}: {
  days: DayCalories[];
  average: number;
  target: number;
  /** The day the page shows, which is the last bar. */
  date: LocalDate;
  isToday: boolean;
}) {
  // A little room above, so the highest bar and the line are not on the edge.
  const top = Math.max(target, ...days.map(({ calories }) => calories)) * 1.05;
  return (
    <Card
      id="calorie-week"
      title={isToday ? "This week" : `The week up to ${monthDay(date)}`}
      action={
        <Link
          href="/nutrition/history"
          aria-label="Food history"
          className={CARD_LINK_CLASS}
        >
          History
        </Link>
      }
    >
      <p className="text-sm tabular-nums text-neutral-400">
        Average {wholeNumber(average)} kcal a day. The dashed line is your {wholeNumber(target)}{" "}
        target.
      </p>
      <div className="relative mt-3">
        <span
          aria-hidden="true"
          style={{ bottom: `calc(1.5rem + ${target / top} * 8.75rem)` }}
          className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-neutral-400"
        />
        <ol className="flex">
          {days.map(({ date: day, calories }) => {
            const isLast = day === date;
            const name = isLast && isToday ? "Today" : shortDate(day).split(",")[0];
            const label = `${isLast && isToday ? "Today" : longDate(day)}: ${
              calories > 0 ? `${wholeNumber(calories)} kcal` : "nothing logged"
            }`;
            return (
              <li key={day} className="min-w-0 flex-1">
                <Link
                  href={isLast && isToday ? "/nutrition" : `/nutrition?date=${day}`}
                  aria-label={label}
                  aria-current={isLast ? "date" : undefined}
                  title={label}
                  className="block rounded-lg transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span className="flex h-[8.75rem] items-end justify-center border-b border-white/15">
                    {calories > 0 ? (
                      <span
                        style={{ height: `${Math.max(2, (calories / top) * 100)}%` }}
                        className={clsx(
                          "w-full max-w-6 rounded-t",
                          isLast ? "bg-[#19c6ed]" : "bg-[#2b6f86]",
                        )}
                      />
                    ) : null}
                  </span>
                  <span
                    className={clsx(
                      "block h-6 pt-1.5 text-center text-xs leading-none",
                      isLast ? "font-medium text-white" : "text-neutral-400",
                    )}
                  >
                    {name}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </Card>
  );
}
