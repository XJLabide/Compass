import { Plus } from "lucide-react";

import Block from "@/components/ui/Block";
import { wholeNumber } from "@/lib/nutrition/meals";
import { BLUE_PRIMARY_BUTTON_CLASS, QUIET_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** What is left to eat, and the button to log food. */
export default function CaloriesBlock({
  title,
  logged,
  target,
  onLog,
  copyLabel,
  onCopy,
}: {
  title: string;
  logged: number;
  target: number;
  /** Left out when the day can no longer be changed. */
  onLog?: () => void;
  /** Such as "Copy yesterday". */
  copyLabel?: string;
  /** Left out when the day before has no food. */
  onCopy?: () => void;
}) {
  const summary =
    logged > 0
      ? `${wholeNumber(logged)} of ${wholeNumber(target)} kcal logged`
      : "Nothing logged yet";
  return (
    <Block labelledBy="calories-heading">
      <h2 id="calories-heading" className="text-base font-semibold">
        {title}
      </h2>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <strong className="text-[clamp(3.5rem,6vw,4.5rem)] font-semibold leading-none tracking-[-0.045em] tabular-nums">
          {wholeNumber(Math.max(0, target - logged))}
        </strong>
        <span className="text-lg font-medium">kcal</span>
      </p>
      <p className="mt-3 text-sm text-[#c1d2da]">{summary}</p>
      {logged > target ? (
        <p className="mt-1 text-sm font-medium">
          {wholeNumber(logged - target)} kcal above target
        </p>
      ) : null}
      <div
        role="progressbar"
        aria-label="Calories logged"
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={Math.min(logged, target)}
        aria-valuetext={summary}
        className="mt-5 h-2 overflow-hidden rounded-full bg-[#34606f]"
      >
        <div
          className="h-full rounded-full bg-[#19c6ed] transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${Math.min(100, (logged / target) * 100)}%` }}
        />
      </div>
      {onLog ? (
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={onLog} className={BLUE_PRIMARY_BUTTON_CLASS}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            Log food
          </button>
          {onCopy ? (
            <button type="button" onClick={onCopy} className={QUIET_BUTTON_CLASS}>
              {copyLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </Block>
  );
}
