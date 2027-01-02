import type { CalendarItemDoc, LocalDate, ProgramDoc, SessionDoc } from "@/lib/db/types";
import { dowOfIso } from "@/lib/routines/helpers";
import { findDoneWorkout } from "@/lib/workout/doneWorkout";
import { getTodayScheduled } from "@/lib/workout/scheduling";

export interface ScheduleEntry {
  id: string;
  kind: "event" | "workout";
  title: string;
  startTime?: string;
  endTime?: string;
  detail?: string;
  /** The finished workout that took the planned one's place. */
  doneId?: string;
}

function occursOn(item: CalendarItemDoc, date: LocalDate): boolean {
  if (!item.active) return false;
  const weekday = dowOfIso(date);
  if (item.type === "class") {
    if (item.startDate && date < item.startDate) return false;
    if (item.endDate && date > item.endDate) return false;
    return item.weekdays.includes(weekday);
  }
  if (item.recurrence === "weekly") return item.weekdays?.includes(weekday) ?? false;
  return item.date === date;
}

/**
 * The day's commitments in time order: all-day items, timed items, then the
 * planned workout, which has no set time. Rest days add no workout.
 */
export function buildSchedule(
  items: readonly { id: string; data: CalendarItemDoc }[],
  program: ProgramDoc | null,
  date: LocalDate,
  sessions: readonly { id: string; data: SessionDoc }[] = [],
): ScheduleEntry[] {
  const entries: ScheduleEntry[] = items
    .filter(({ data }) => occursOn(data, date))
    .map(({ id, data }) => ({
      id,
      kind: "event" as const,
      title: data.title,
      startTime: data.startTime || undefined,
      endTime: data.endTime || undefined,
      detail: data.location || undefined,
    }))
    .sort(
      (a, b) =>
        (a.startTime ?? "").localeCompare(b.startTime ?? "") ||
        a.title.localeCompare(b.title),
    );

  const workout = getTodayScheduled(program, dowOfIso(date));
  if (workout.kind === "session") {
    const count = workout.session.exercises.length;
    const done = findDoneWorkout(sessions, date, workout.session.id);
    entries.push({
      id: "workout",
      kind: "workout",
      title: done?.name ?? workout.session.name,
      doneId: done?.id,
      detail:
        !done && count > 0 ? `${count} ${count === 1 ? "exercise" : "exercises"}` : undefined,
    });
  }
  return entries;
}

export function isPastEntry(entry: ScheduleEntry, time: string): boolean {
  const end = entry.endTime ?? entry.startTime;
  if (!end) return false;
  // An event that ends after midnight is still running late in the evening.
  if (entry.startTime && end < entry.startTime) return false;
  return end < time;
}

/** The next entry with a start time at or after `time` ("HH:MM"). */
export function nextEntry(
  entries: readonly ScheduleEntry[],
  time: string,
): ScheduleEntry | null {
  return entries.find(({ startTime }) => startTime && startTime >= time) ?? null;
}
