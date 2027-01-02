"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import clsx from "clsx";

import { isPastEntry, nextEntry, type ScheduleEntry } from "@/lib/today/schedule";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import Card, { CARD_LINK_CLASS } from "@/components/ui/Card";

export default function ScheduleCard({
  entries,
  time,
  isPastDay,
  canStartWorkout,
  hasProgram,
}: {
  entries: ScheduleEntry[];
  /** Current "HH:MM", or null when the day on screen is not the actual date. */
  time: string | null;
  isPastDay: boolean;
  canStartWorkout: boolean;
  /** Without a program, workouts never show here, so it offers to pick one. */
  hasProgram: boolean;
}) {
  const [showEarlier, setShowEarlier] = useState(false);
  const earlier = time ? entries.filter((entry) => isPastEntry(entry, time)) : [];
  const remaining = entries.filter((entry) => !earlier.includes(entry));
  const next = time ? nextEntry(entries, time) : null;

  return (
    <Card
      id="schedule"
      title="Schedule"
      action={
        <Link href="/calendar" className={CARD_LINK_CLASS}>
          Calendar
        </Link>
      }
    >
      {earlier.length > 0 ? (
        <>
          <button
            type="button"
            aria-expanded={showEarlier}
            onClick={() => setShowEarlier(!showEarlier)}
            className={`${CARD_BUTTON_CLASS} my-1`}
          >
            {earlier.length} earlier
            <ChevronDown
              aria-hidden="true"
              className={clsx("h-4 w-4 transition-transform", showEarlier && "rotate-180")}
            />
          </button>
          {showEarlier ? (
            <ul aria-label="Earlier today" className="divide-y divide-white/10">
              {earlier.map((entry) => (
                <ScheduleRow key={entry.id} entry={entry} isPast />
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      {remaining.length > 0 ? (
        <ul className="divide-y divide-white/10">
          {remaining.map((entry) => (
            <ScheduleRow
              key={entry.id}
              entry={entry}
              isNext={entry === next}
              canStartWorkout={canStartWorkout}
            />
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-neutral-400">
          {isPastDay
            ? "Nothing was scheduled."
            : earlier.length > 0
              ? "Nothing else today."
              : "Nothing scheduled today."}
        </p>
      )}
      {entries.length === 0 && !isPastDay ? (
        <div className="mt-1 flex flex-wrap gap-2">
          <Link href="/calendar?add=event" className={CARD_BUTTON_CLASS}>
            Add event
          </Link>
          {hasProgram ? null : (
            <Link href="/fitness" className={CARD_BUTTON_CLASS}>
              Pick a training program
            </Link>
          )}
        </div>
      ) : null}
    </Card>
  );
}

function whenLabel({ kind, startTime, endTime, doneId }: ScheduleEntry): string {
  if (doneId) return "Workout";
  if (startTime) return endTime ? `${startTime} to ${endTime}` : startTime;
  return kind === "workout" ? "Any time" : "All day";
}

function ScheduleRow({
  entry,
  isPast = false,
  isNext = false,
  canStartWorkout = false,
}: {
  entry: ScheduleEntry;
  isPast?: boolean;
  isNext?: boolean;
  canStartWorkout?: boolean;
}) {
  return (
    <li className="flex min-h-11 items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p
          className={clsx(
            "line-clamp-2 break-words text-sm",
            isPast ? "text-neutral-400" : "font-medium text-neutral-100",
          )}
        >
          {entry.title}
        </p>
        <p className="flex flex-wrap gap-x-3 text-sm text-neutral-400">
          {isNext ? <span className="text-accent">Next</span> : null}
          <span className="tabular-nums">{whenLabel(entry)}</span>
          {entry.detail ? <span className="min-w-0 break-words">{entry.detail}</span> : null}
        </p>
      </div>
      {entry.doneId ? (
        <Link
          href={`/workout/${entry.doneId}`}
          aria-label={`${entry.title}, done. Open it`}
          className={`${CARD_LINK_CLASS} shrink-0 gap-2`}
        >
          <Check aria-hidden="true" className="h-4 w-4" />
          Done
        </Link>
      ) : entry.kind === "workout" && canStartWorkout ? (
        <Link href="/workout" className={CARD_BUTTON_CLASS}>
          Start workout
        </Link>
      ) : null}
    </li>
  );
}
