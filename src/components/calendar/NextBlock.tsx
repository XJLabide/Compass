import type { ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import Block from "@/components/ui/Block";
import { timeLabel } from "@/lib/calendar/items";
import { countLabel } from "@/lib/fitness/format";
import type { LocalDate } from "@/lib/db/types";
import { dayName, daysBetween } from "@/lib/today/dates";
import { isPastEntry, nextEntry, type ScheduleEntry } from "@/lib/today/schedule";
import { BLUE_PRIMARY_BUTTON_CLASS, QUIET_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** "Tomorrow", "Friday", "Friday, Jan 15", or with its year when far ahead. */
function dayAhead(date: LocalDate, today: LocalDate): string {
  const days = daysBetween(today, date);
  if (days === 1) return "Tomorrow";
  const name = dayName(date, today);
  return days > 300 ? `${name}, ${date.slice(0, 4)}` : name;
}

/** A short block: what is next, today or later, and the button to add something. */
export default function NextBlock({
  entries,
  later,
  today,
  dueCount,
  time,
  isEmpty,
  hasWorkouts,
  onAdd,
}: {
  /** Today's events and classes, in time order. */
  entries: ScheduleEntry[];
  /** The first event after today. */
  later: { date: LocalDate; entry: ScheduleEntry } | null;
  today: LocalDate;
  /** Open todos due today. */
  dueCount: number;
  /** Current "HH:MM". */
  time: string;
  /** Nothing has been added to the calendar at all. */
  isEmpty: boolean;
  /** The program still puts workouts on the calendar. */
  hasWorkouts: boolean;
  onAdd: () => void;
}) {
  const next = nextEntry(entries, time);
  const left = entries.filter((entry) => !isPastEntry(entry, time));
  // Underway, or on all day, when nothing else has a start time ahead.
  const current = left.find(({ startTime }) => startTime) ?? left[0];
  const shown = next ?? current;

  const due = dueCount > 0 ? `${countLabel(dueCount, "todo")} due today` : null;
  let title: string;
  let note: ReactNode;
  if (isEmpty) {
    title = hasWorkouts ? "No events yet" : "Nothing planned yet";
    note = "Tap any day in Month, or start here";
  } else if (shown) {
    title = `${next ? "Next" : "Now"}: ${shown.title}`;
    note = `Today, ${shown.startTime ? timeLabel(shown) : "all day"}`;
  } else if (later) {
    const { date, entry } = later;
    title = `Next: ${entry.title}`;
    note = (
      <span className="flex flex-wrap gap-x-3">
        <span>
          {dayAhead(date, today)}, {entry.startTime ? timeLabel(entry) : "all day"}
        </span>
        {due ? <span>{due}</span> : null}
      </span>
    );
  } else {
    title = entries.length > 0 ? "Nothing else today" : "No events today";
    note = due;
  }

  return (
    <Block labelledBy="next-heading">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-4">
        <div className="min-w-[min(100%,9rem)] flex-1">
          <h2
            id="next-heading"
            className="line-clamp-2 break-words text-xl font-semibold leading-tight tracking-tight"
          >
            {title}
          </h2>
          {note ? <p className="mt-1 text-sm tabular-nums text-[#c1d2da]">{note}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="calendar-add-button"
            onClick={onAdd}
            className={BLUE_PRIMARY_BUTTON_CLASS}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            Add event
          </button>
          {isEmpty ? (
            <Link href="/settings#integrations" className={QUIET_BUTTON_CLASS}>
              Connect Google Calendar
            </Link>
          ) : null}
        </div>
      </div>
    </Block>
  );
}
