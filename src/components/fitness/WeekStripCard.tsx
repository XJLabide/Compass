"use client";

import Link from "next/link";
import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import Card from "@/components/ui/Card";
import type { LocalDate } from "@/lib/db/types";
import { activityName, type FitnessWeekDay } from "@/lib/fitness/overview";
import { longDate, monthDay } from "@/lib/today/dates";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import HealthNumbers from "./HealthNumbers";
import { useHealthMetrics } from "./useFitness";

function dayStatus({ completed, inProgress, plannedName }: FitnessWeekDay): string {
  if (completed.length > 0) return completed.map(({ session }) => activityName(session)).join(", ");
  if (inProgress.length > 0) return "In progress";
  return plannedName ?? "Rest";
}

/** The week day by day. Choosing a day shows what it holds below. */
export default function WeekStripCard({
  uid,
  days,
  today,
  isThisWeek,
  starting,
  onMove,
  onStart,
}: {
  uid: string;
  days: FitnessWeekDay[];
  today: LocalDate;
  isThisWeek: boolean;
  starting: boolean;
  /** -1 for the week before, 1 for the week after. */
  onMove: (weeks: number) => void;
  onStart: (date: LocalDate, planned: { id: string; name: string }) => void;
}) {
  const [chosenDate, setChosenDate] = useState<LocalDate | null>(null);
  const chosen =
    days.find(({ date }) => date === chosenDate) ??
    days.find(({ date }) => date === today) ??
    days[0];
  const arrows = [
    { label: "Previous week", Icon: ChevronLeft, weeks: -1 },
    { label: "Next week", Icon: ChevronRight, weeks: 1 },
  ];

  return (
    <Card
      id="week"
      title={isThisWeek ? "This week" : `${monthDay(days[0].date)} to ${monthDay(days[6].date)}`}
      action={
        <div className="-mr-3 flex">
          {arrows.map(({ label, Icon, weeks }) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              onClick={() => onMove(weeks)}
              className="flex h-11 w-11 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <Icon aria-hidden="true" className="h-5 w-5" />
            </button>
          ))}
        </div>
      }
    >
      <div role="group" aria-label="Days" className="mt-1 grid grid-cols-7 gap-1 lg:gap-2">
        {days.map((day) => {
          const isDone = day.completed.length > 0;
          const isActive = day.inProgress.length > 0;
          return (
            <button
              key={day.date}
              type="button"
              aria-pressed={day.date === chosen.date}
              aria-label={`${longDate(day.date)}${day.date === today ? ", today" : ""}: ${
                isDone ? "done, " : day.plannedName && !isActive ? "planned, " : ""
              }${dayStatus(day)}`}
              onClick={() => setChosenDate(day.date)}
              className={clsx(
                "flex min-h-16 min-w-0 flex-col items-center justify-center rounded-lg text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent lg:items-start lg:px-3 lg:py-2.5",
                day.date === chosen.date
                  ? "bg-[#343438] text-white"
                  : "bg-[#202023] text-neutral-400 hover:bg-[#2a2a2e]",
              )}
            >
              <span className="lg:flex lg:items-baseline lg:gap-1.5">
                <span className="block lg:hidden">{day.day.slice(0, 1)}</span>
                <span className="hidden text-sm font-semibold text-white lg:inline">{day.day}</span>
                <span
                  className={clsx(
                    "block text-sm tabular-nums lg:inline",
                    day.date === today ? "font-semibold text-accent" : "text-neutral-100",
                  )}
                >
                  {Number(day.date.slice(-2))}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={clsx(
                  "mt-1.5 h-1.5 w-1.5 rounded-full lg:hidden",
                  isDone
                    ? "bg-accent"
                    : isActive
                      ? "bg-amber-400"
                      : day.plannedName && "ring-1 ring-inset ring-neutral-400",
                )}
              />
              <span
                className={clsx(
                  "mt-1 hidden w-full truncate text-left text-sm lg:block",
                  isDone ? "text-neutral-100" : "text-neutral-400",
                )}
              >
                {dayStatus(day)}
              </span>
            </button>
          );
        })}
      </div>
      <DayDetails
        key={chosen.date}
        uid={uid}
        day={chosen}
        today={today}
        starting={starting}
        onStart={onStart}
      />
    </Card>
  );
}

function DayDetails({
  uid,
  day,
  today,
  starting,
  onStart,
}: {
  uid: string;
  day: FitnessWeekDay;
  today: LocalDate;
  starting: boolean;
  onStart: (date: LocalDate, planned: { id: string; name: string }) => void;
}) {
  // Today's numbers already have their own card.
  const { metrics } = useHealthMetrics(uid, day.date);
  const { completed, inProgress, plannedName, plannedSessionId, date } = day;
  const planned =
    plannedName && plannedSessionId ? { id: plannedSessionId, name: plannedName } : null;

  const lines = [
    completed.length > 0
      ? `Done: ${completed.map(({ session }) => activityName(session)).join(", ")}`
      : null,
    planned ? `Planned: ${planned.name}` : null,
  ].filter(Boolean);

  return (
    <div className="mt-4 text-sm">
      <h3 className="font-medium text-neutral-100">{longDate(date)}</h3>
      {lines.length > 0 ? (
        lines.map((line) => (
          <p key={line} className="mt-0.5 break-words text-neutral-400">
            {line}
          </p>
        ))
      ) : (
        <p className="mt-0.5 text-neutral-400">
          {date < today ? "No activity." : "Nothing planned."}
        </p>
      )}
      {inProgress[0] ? (
        <Link href={`/workout/${inProgress[0].id}`} className={`${CARD_BUTTON_CLASS} mt-3`}>
          Resume workout
        </Link>
      ) : planned ? (
        <button
          type="button"
          disabled={starting}
          onClick={() => onStart(date, planned)}
          className={`${CARD_BUTTON_CLASS} mt-3 max-w-full`}
        >
          <span className="truncate">Start {planned.name}</span>
        </button>
      ) : null}
      {metrics && date !== today ? (
        <div className="mt-4 border-t border-white/10 pt-4">
          <HealthNumbers metrics={metrics} />
        </div>
      ) : null}
    </div>
  );
}
