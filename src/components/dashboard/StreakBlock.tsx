import Link from "next/link";
import clsx from "clsx";

import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import type { Streak } from "@/lib/dashboard/home";
import { BLUE_PRIMARY_BUTTON_CLASS, QUIET_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { cn } from "@/lib/utils";

const HEADING_ID = "streak-heading";

function countDays(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/** How many days in a row have a daily log, and the way to add today's. */
export default function StreakBlock({
  streak,
  isDayLogged,
}: {
  streak: Streak;
  /** Whether the day in progress has a daily log. */
  isDayLogged: boolean;
}) {
  const { current, upToYesterday, best, recentDays } = streak;
  const length = current || upToYesterday;
  const loggedCount = recentDays.filter(({ isLogged }) => isLogged).length;

  return (
    <Block labelledBy={HEADING_ID}>
      <div className="flex h-full flex-col">
        {length > 0 ? (
          <>
            <h2 id={HEADING_ID} className="text-base font-semibold">
              {current > 0 ? "Current streak" : "Streak up to yesterday"}
            </h2>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="text-[64px] font-semibold leading-none tracking-tight tabular-nums">
                {length}
              </span>
              <span className="text-lg font-semibold">{length === 1 ? "day" : "days"}</span>
            </p>
            <p className="mt-3 text-sm text-[#c1d2da]">
              Best streak {countDays(best)}.{isDayLogged ? " Logged for today." : null}
            </p>
          </>
        ) : (
          <>
            <h2 id={HEADING_ID} className={BLOCK_STATEMENT_CLASS}>
              {best > 0 ? "Start a new streak" : "Log your first day"}
            </h2>
            <p className="mt-2 max-w-prose text-sm text-[#c1d2da]">
              {best > 0
                ? `It counts the days in a row with a daily log. Your best is ${countDays(best)}.`
                : "Weight, sleep, mood or a short note. Your streak, weekly averages and trends all start from it."}
            </p>
          </>
        )}

        {best > 0 ? (
          <div
            role="img"
            aria-label={`${loggedCount} of the last 14 days logged`}
            // Beside a taller card, the days grow to fill the block.
            className="mt-5 flex flex-1 flex-col"
          >
            <div className="flex max-h-28 min-h-7 flex-1 gap-1.5">
              {recentDays.map(({ date, isLogged }) => (
                <span
                  key={date}
                  className={clsx(
                    "min-w-0 flex-1 rounded-md",
                    isLogged ? "bg-[#19c6ed]" : "bg-[#3a6073]",
                  )}
                />
              ))}
            </div>
            <div className="mt-2 flex justify-between text-sm text-[#c1d2da]">
              <span>Last 14 days</span>
              <span>{loggedCount} logged</span>
            </div>
          </div>
        ) : null}

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
          <Link href="/check-in" className={cn(BLUE_PRIMARY_BUTTON_CLASS, "px-5 sm:px-6")}>
            Open daily log
          </Link>
          <Link href="/today" className={QUIET_BUTTON_CLASS}>
            Past days
          </Link>
        </div>
      </div>
    </Block>
  );
}
