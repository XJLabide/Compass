"use client";

import clsx from "clsx";

import { shiftLocalDate } from "@/components/checkin/DatePicker";
import Card from "@/components/ui/Card";
import LineChart from "@/components/ui/LineChart";
import type { DailyDoc, LocalDate, UnitSystem } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import { dayName, daysBetween, longDate, monthDay, shortDate } from "@/lib/today/dates";
import { kgToDisplay, weightUnitLabel } from "@/lib/workout/units";

/** Fewer than this do not make a line or an average. */
const MIN_POINTS = 3;
const MOOD_ROWS = 3;

const oneDecimal = (value: number) =>
  value.toLocaleString(undefined, { maximumFractionDigits: 1 });

/** "Yesterday", "Sunday" or "Friday, Dec 18" */
function whenLabel(day: LocalDate, date: LocalDate, today: LocalDate): string {
  if (day === today) return "Today";
  if (daysBetween(day, today) === 1) return "Yesterday";
  return dayName(day, date);
}

/** Whether there is anything to compare the day with. */
export function hasRecent(days: DailyDoc[]): boolean {
  return (
    days.some(({ bodyweightKg, mood }) => bodyweightKg !== undefined || mood !== undefined) ||
    days.filter(({ sleepHours }) => sleepHours !== undefined).length >= MIN_POINTS
  );
}

/**
 * Bodyweight, sleep and mood of late, beside the form. They show what is saved,
 * not what is being typed.
 */
export default function RecentCards({
  days,
  date,
  today,
  unitSystem,
}: {
  /** The two weeks up to and including `date`, oldest first. */
  days: DailyDoc[];
  date: LocalDate;
  today: LocalDate;
  unitSystem: UnitSystem;
}) {
  const weights = days.flatMap(({ localDate, bodyweightKg }) =>
    bodyweightKg === undefined
      ? []
      : [{ localDate, value: kgToDisplay(bodyweightKg, unitSystem) }],
  );
  const nights = Array.from({ length: 7 }, (_, index) => {
    const night = shiftLocalDate(date, index - 6);
    return { date: night, hours: days.find(({ localDate }) => localDate === night)?.sleepHours };
  });
  const moods = days.filter(({ mood, localDate }) => mood !== undefined && localDate !== date);

  return (
    <>
      {weights.length > 0 ? (
        <WeightCard points={weights} unit={weightUnitLabel(unitSystem)} />
      ) : null}
      <SleepCard nights={nights} />
      {moods.length > 0 ? (
        <Card id="recent-mood" title="Mood">
          <dl className="divide-y divide-white/10">
            {moods
              .slice(-MOOD_ROWS)
              .reverse()
              .map(({ localDate, mood }) => (
                <div key={localDate} className="flex min-h-11 items-center justify-between gap-3">
                  <dt className="text-neutral-100">{whenLabel(localDate, date, today)}</dt>
                  <dd className="tabular-nums text-neutral-100">{mood} of 5</dd>
                </div>
              ))}
          </dl>
        </Card>
      ) : null}
    </>
  );
}

function WeightCard({
  points,
  unit,
}: {
  points: { localDate: LocalDate; value: number }[];
  unit: string;
}) {
  const first = points[0];
  const last = points[points.length - 1];
  // Compare what is shown, so 0.04 does not read as "Up 0 kg".
  const change = Math.round(last.value * 10) / 10 - Math.round(first.value * 10) / 10;
  const summary =
    points.length === 1
      ? `On ${longDate(last.localDate)}`
      : Math.abs(change) < 0.05
        ? `Same as ${monthDay(first.localDate)}`
        : `${change > 0 ? "Up" : "Down"} ${oneDecimal(Math.abs(change))} ${unit} since ${monthDay(first.localDate)}`;
  return (
    <Card id="recent-weight" title="Bodyweight">
      <p className="text-2xl font-semibold tracking-tight tabular-nums text-white">
        {oneDecimal(last.value)} {unit}
      </p>
      <p className="text-sm tabular-nums text-neutral-400">{summary}</p>
      {points.length >= MIN_POINTS ? (
        <div className="mt-2">
          <LineChart points={points} />
        </div>
      ) : null}
    </Card>
  );
}

function SleepCard({ nights }: { nights: { date: LocalDate; hours: number | undefined }[] }) {
  const slept = nights.flatMap(({ hours }) => (hours === undefined ? [] : [hours]));
  if (slept.length < MIN_POINTS) return null;
  const average = slept.reduce((sum, hours) => sum + hours, 0) / slept.length;
  const highest = Math.max(...slept, 1);
  return (
    <Card id="recent-sleep" title="Sleep">
      <p className="text-2xl font-semibold tracking-tight tabular-nums text-white">
        {oneDecimal(average)} h
      </p>
      <p className="text-sm text-neutral-400">
        {slept.length === nights.length
          ? "Average for the last 7 nights"
          : `Average of ${countLabel(slept.length, "night")} in the last 7`}
      </p>
      <ol className="mt-3 flex">
        {nights.map(({ date, hours }, index) => {
          const isLast = index === nights.length - 1;
          return (
            <li key={date} className="min-w-0 flex-1 text-center text-xs tabular-nums">
              <span className="sr-only">
                {longDate(date)}: {hours === undefined ? "not logged" : `${oneDecimal(hours)} hours`}
              </span>
              <span aria-hidden="true">
                <span className="flex h-28 flex-col items-center justify-end border-b border-white/15">
                  {hours === undefined ? null : (
                    <>
                      <span className="mb-1 text-neutral-200">{oneDecimal(hours)}</span>
                      <span
                        // The label above takes the rest of the height.
                        style={{ height: `${Math.max(2, (hours / highest) * 80)}%` }}
                        className={clsx(
                          "w-full max-w-6 shrink-0 rounded-t",
                          isLast ? "bg-[#19c6ed]" : "bg-[#2b6f86]",
                        )}
                      />
                    </>
                  )}
                </span>
                <span
                  className={clsx(
                    "block pt-1.5",
                    isLast ? "font-medium text-white" : "text-neutral-400",
                  )}
                >
                  {shortDate(date).split(",")[0]}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
