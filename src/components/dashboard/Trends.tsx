import clsx from "clsx";

import { CardNote } from "@/components/dashboard/WeekCard";
import Card from "@/components/ui/Card";
import LineChart from "@/components/ui/LineChart";
import type { TrendPoint } from "@/lib/dashboard/trends";
import { monthDay } from "@/lib/today/dates";

/** A line drawn from fewer points than this would mislead. */
export const MIN_TREND_POINTS = 3;

export interface Trend {
  id: string;
  title: string;
  unit: string;
  digits: number;
  /** Bodyweight says how far it moved. The others vary by day, so they say their average. */
  summary: "change" | "average" | "weekly average";
  /** In display units, oldest first. */
  points: TrendPoint[];
}

function format(value: number, { digits, unit }: Trend): string {
  const number = value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${number} ${unit}`;
}

function summarize(trend: Trend): string {
  const { points, summary } = trend;
  if (summary !== "change") {
    const total = points.reduce((sum, { value }) => sum + value, 0);
    const label = summary === "average" ? "Average" : "Weekly average";
    return `${label} ${format(total / points.length, trend)}`;
  }
  const change = points[points.length - 1].value - points[0].value;
  const size = format(Math.abs(change), trend);
  const since = monthDay(points[0].localDate);
  if (Number.parseFloat(size) === 0) return `Same as ${since}`;
  return `${change > 0 ? "Up" : "Down"} ${size} since ${since}`;
}

/** The last eight weeks, one small chart each. */
export default function Trends({ trends }: { trends: Trend[] }) {
  if (trends.length === 0) return null;
  return (
    <section aria-labelledby="trends-heading">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="trends-heading" className="text-xl font-semibold text-white">
          Trends
        </h2>
        <CardNote>Last 8 weeks</CardNote>
      </div>
      <div
        className={clsx(
          "grid gap-3",
          trends.length > 1 && "grid-cols-2",
          trends.length === 3 && "xl:grid-cols-3 [&>:last-child]:col-span-2 xl:[&>:last-child]:col-span-1",
          trends.length === 4 && "xl:grid-cols-4",
        )}
      >
        {trends.map((trend) => (
          <Card key={trend.id} id={`trend-${trend.id}`} title={trend.title}>
            <p className="text-xl font-semibold tracking-tight tabular-nums text-white sm:text-2xl">
              {format(trend.points[trend.points.length - 1].value, trend)}
            </p>
            <p className="mb-2 min-h-10 text-sm [text-wrap:balance] tabular-nums text-neutral-400 xl:min-h-0">
              {summarize(trend)}
            </p>
            <LineChart points={trend.points} />
          </Card>
        ))}
      </div>
    </section>
  );
}
