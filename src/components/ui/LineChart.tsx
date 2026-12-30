import type { LocalDate } from "@/lib/db/types";
import { daysBetween, monthDay } from "@/lib/today/dates";

/**
 * A small line over time, with a dot on the latest value. The card around it
 * says the numbers, so the line is hidden from screen readers.
 */
export default function LineChart({
  points,
}: {
  /** At least two, oldest first. */
  points: { localDate: LocalDate; value: number }[];
}) {
  const first = points[0];
  const last = points[points.length - 1];
  const days = daysBetween(first.localDate, last.localDate) || 1;
  const values = points.map(({ value }) => value);
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  const place = ({ localDate, value }: (typeof points)[number]) => ({
    x: (daysBetween(first.localDate, localDate) / days) * 100,
    // A flat line runs through the middle.
    y: range === 0 ? 50 : 100 - ((value - min) / range) * 100,
  });
  const end = place(last);

  return (
    <div aria-hidden="true">
      <div className="border-b border-white/15 py-2 pr-1.5">
        <div className="relative h-16">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
          >
            <polyline
              points={points
                .map(place)
                .map(({ x, y }) => `${x},${y}`)
                .join(" ")}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
              strokeLinecap="round"
              className="fill-none stroke-accent stroke-2"
            />
          </svg>
          <span
            style={{ left: `${end.x}%`, top: `${end.y}%` }}
            className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-[#18181a]"
          />
        </div>
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-neutral-400">
        <span>{monthDay(first.localDate)}</span>
        <span>{monthDay(last.localDate)}</span>
      </div>
    </div>
  );
}
