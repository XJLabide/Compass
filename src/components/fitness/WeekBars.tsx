import type { LocalDate } from "@/lib/db/types";
import { monthDay } from "@/lib/today/dates";

/** One bar a week, named by the Monday it starts on. */
export default function WeekBars({
  weeks,
  label,
}: {
  weeks: { start: LocalDate; value: number }[];
  /** What the bars count, with its unit: "3 sessions". */
  label: (value: number) => string;
}) {
  const highest = Math.max(1, ...weeks.map(({ value }) => value));
  return (
    <div
      role="img"
      aria-label={weeks
        .map(({ start, value }) => `Week of ${monthDay(start)}: ${label(value)}`)
        .join("; ")}
      className="mt-2 flex gap-2"
    >
      {weeks.map(({ start, value }) => (
        <div key={start} className="min-w-0 flex-1 text-center text-xs tabular-nums">
          <span className="text-neutral-100">{value}</span>
          <div className="my-1.5 flex h-20 items-end border-b border-white/15">
            {value > 0 ? (
              <div
                className="mx-auto w-full max-w-12 rounded-t bg-accent"
                style={{ height: `${Math.max(4, (value / highest) * 100)}%` }}
              />
            ) : null}
          </div>
          <span className="text-neutral-400">{monthDay(start)}</span>
        </div>
      ))}
    </div>
  );
}
