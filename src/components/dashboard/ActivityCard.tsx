import clsx from "clsx";

import { CardNote } from "@/components/dashboard/WeekCard";
import Card from "@/components/ui/Card";
import type { ActivityKind, buildActivityWeeks } from "@/lib/dashboard/home";
import { longDate } from "@/lib/today/dates";

const KINDS: { kind: ActivityKind; label: string; className: string }[] = [
  { kind: "nothing", label: "Nothing", className: "bg-[#2a2a2e]" },
  { kind: "log", label: "Log", className: "bg-[#1d4f63]" },
  { kind: "workout", label: "Workout", className: "bg-[#1b8cad]" },
  { kind: "both", label: "Both", className: "bg-[#63d3ed]" },
];
const CLASS_BY_KIND = new Map(KINDS.map(({ kind, className }) => [kind, className]));

/** Twelve weeks of days, a column per week from Sunday down to Saturday. */
export default function ActivityCard({
  weeks,
}: {
  weeks: ReturnType<typeof buildActivityWeeks>;
}) {
  const days = weeks.flat().filter((day) => day !== null);
  const count = (...kinds: ActivityKind[]) =>
    days.filter(({ kind }) => kinds.includes(kind)).length;

  return (
    <Card id="activity" title="Activity" action={<CardNote>Last 12 weeks</CardNote>}>
      <div
        role="img"
        aria-label={`${count("log", "both")} days with a daily log and ${count("workout", "both")} with a workout`}
        className="flex gap-1"
      >
        {weeks.map((week, index) => (
          <div key={index} className="flex min-w-0 flex-1 flex-col gap-1">
            {week.map((day, weekday) => (
              <span
                key={weekday}
                title={day ? longDate(day.date) : undefined}
                className={clsx("h-4 rounded xl:h-5", day && CLASS_BY_KIND.get(day.kind))}
              />
            ))}
          </div>
        ))}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-400">
        {KINDS.map(({ kind, label, className }) => (
          <li key={kind} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={clsx("h-3 w-3 rounded", className)} />
            {label}
          </li>
        ))}
      </ul>
    </Card>
  );
}
