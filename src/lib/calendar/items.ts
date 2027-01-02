import type {
  CalendarClassItemDoc,
  CalendarEventItemDoc,
  CalendarItemDoc,
  LocalDate,
  ProgramDoc,
  SessionDoc,
  TodoDoc,
} from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import { longDate, monthDay } from "@/lib/today/dates";
import { findDoneWorkout } from "@/lib/workout/doneWorkout";
import { getTodayScheduled } from "@/lib/workout/scheduling";

export type CalendarRow = { id: string; data: CalendarItemDoc };
export type CalendarClassRow = { id: string; data: CalendarClassItemDoc };
export type CalendarEventRow = { id: string; data: CalendarEventItemDoc };
export type TodoRow = { id: string; data: TodoDoc };
export type ItemKind = "class" | "event" | "todo";
export type CalendarView = "day" | "week" | "month" | "agenda";
/** The item a dialog edits or deletes. */
export type CalendarTarget =
  | { kind: "class"; row: CalendarClassRow }
  | { kind: "event"; row: CalendarEventRow }
  | { kind: "todo"; row: TodoRow };

export type ScheduleItem = {
  id: string;
  /** Planned workouts come from the program, so they are not edited here. */
  kind: ItemKind | "workout";
  title: string;
  date: LocalDate;
  startTime?: string;
  endTime?: string;
  location?: string;
  externalSource?: "google_calendar";
  externalUrl?: string;
  /** Exercises in a planned workout, such as "6 exercises". */
  detail?: string;
  /** The page in Compass where a planned workout is started or changed. */
  href?: string;
  /** A planned workout that is finished. */
  isDone?: boolean;
  /** Null for a planned workout. */
  row: CalendarRow | TodoRow | null;
};

export const AGENDA_WINDOW_DAYS = 14;

export function parseIsoDate(iso: LocalDate): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function toIsoDate(date: Date): LocalDate {
  return date.toISOString().slice(0, 10);
}

export function addDaysIso(iso: LocalDate, days: number): LocalDate {
  const date = parseIsoDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

export function localToday(timeZone?: string): LocalDate {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone || undefined,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

export function monthAnchorFromIso(iso: LocalDate): Date {
  const date = parseIsoDate(iso);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export function shiftMonth(anchor: Date, delta: number): Date {
  return new Date(
    Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + delta, 1),
  );
}

export function startOfWeekIso(iso: LocalDate): LocalDate {
  const date = parseIsoDate(iso);
  date.setUTCDate(date.getUTCDate() - date.getUTCDay());
  return toIsoDate(date);
}

export function buildDateRange(startIso: LocalDate, count: number): LocalDate[] {
  return Array.from({ length: count }, (_, index) => addDaysIso(startIso, index));
}

export function formatMonth(anchor: Date): string {
  return new Intl.DateTimeFormat("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(anchor);
}

/** What the calendar shows, such as "December 2026" or "Dec 27 to Jan 2". */
export function viewTitle(
  view: CalendarView,
  selectedDate: LocalDate,
  monthAnchor: Date,
): string {
  if (view === "month") return formatMonth(monthAnchor);
  if (view === "day") return longDate(selectedDate);
  const start = view === "week" ? startOfWeekIso(selectedDate) : selectedDate;
  const end = addDaysIso(start, (view === "week" ? 7 : AGENDA_WINDOW_DAYS) - 1);
  return `${monthDay(start)} to ${monthDay(end)}`;
}

/** The month in whole weeks, from Sunday. */
export function buildMonthCells(anchor: Date): LocalDate[] {
  const start = startOfWeekIso(toIsoDate(anchor));
  const lastDay = addDaysIso(toIsoDate(shiftMonth(anchor, 1)), -1);
  const end = addDaysIso(startOfWeekIso(lastDay), 6);
  const cells = buildDateRange(start, 42);
  return cells.filter((iso) => iso <= end);
}

export function weekdayOf(iso: LocalDate): number {
  return parseIsoDate(iso).getUTCDay();
}

export function isSameMonth(iso: LocalDate, anchor: Date): boolean {
  const date = parseIsoDate(iso);
  return (
    date.getUTCFullYear() === anchor.getUTCFullYear() &&
    date.getUTCMonth() === anchor.getUTCMonth()
  );
}

export function inDateRange(
  iso: LocalDate,
  startDate?: LocalDate,
  endDate?: LocalDate,
): boolean {
  if (startDate && iso < startDate) return false;
  if (endDate && iso > endDate) return false;
  return true;
}

export function itemOccursOn(item: CalendarItemDoc, iso: LocalDate): boolean {
  if (!item.active) return false;
  const dow = weekdayOf(iso);
  if (item.type === "class") {
    return (
      item.weekdays.includes(dow) &&
      inDateRange(iso, item.startDate, item.endDate)
    );
  }
  if (item.recurrence === "weekly") {
    return item.weekdays?.includes(dow) ?? false;
  }
  return item.date === iso;
}

/** The first day after `date` that has an event or class, or null. */
export function nextEventDate(rows: readonly CalendarRow[], date: LocalDate): LocalDate | null {
  const tomorrow = addDaysIso(date, 1);
  const dates = rows.flatMap(({ data }) => {
    if (data.type === "event" && data.recurrence !== "weekly") {
      return data.active && data.date && data.date > date ? [data.date] : [];
    }
    // A class can start later, such as with the next term.
    const start = data.type === "class" ? data.startDate : undefined;
    const from = start && start > tomorrow ? start : tomorrow;
    return buildDateRange(from, 7).find((iso) => itemOccursOn(data, iso)) ?? [];
  });
  return dates.sort()[0] ?? null;
}

/** "09:00 to 10:15", "09:00", "All day", or "Any time" or "Done" for a planned workout */
export function timeLabel({
  kind,
  startTime,
  endTime,
  isDone,
}: {
  kind?: string;
  startTime?: string;
  endTime?: string;
  isDone?: boolean;
}): string {
  if (isDone) return "Done";
  if (startTime && endTime) return `${startTime} to ${endTime}`;
  return startTime || (kind === "workout" ? "Any time" : "All day");
}

export function minutesFromTime(time?: string): number | null {
  if (!time) return null;
  const [hours, minutes] = time.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
}

/**
 * The workout the program plans for a day. Earlier days have none: the program
 * may have been different then, and a plan there would read as a missed workout.
 */
function plannedWorkout(
  iso: LocalDate,
  program: ProgramDoc | null,
  today: LocalDate,
  sessions: readonly { id: string; data: SessionDoc }[],
): ScheduleItem[] {
  if (iso < today) return [];
  const planned = getTodayScheduled(program, weekdayOf(iso));
  if (planned.kind === "rest") return [];
  const { id, name, exercises } = planned.session;
  const done = findDoneWorkout(sessions, iso, id);
  if (done) {
    return [
      {
        id,
        kind: "workout",
        title: done.name,
        date: iso,
        href: `/workout/${done.id}`,
        isDone: true,
        row: null,
      },
    ];
  }
  return [
    {
      id,
      kind: "workout",
      title: name,
      date: iso,
      detail: exercises.length > 0 ? countLabel(exercises.length, "exercise") : undefined,
      href: iso === today ? "/workout" : "/workout/program",
      row: null,
    },
  ];
}

export function buildScheduleItems(
  iso: LocalDate,
  calendarRows: CalendarRow[],
  todoRows: TodoRow[],
  program: ProgramDoc | null,
  today: LocalDate,
  /** Today's workouts. */
  sessions: readonly { id: string; data: SessionDoc }[] = [],
): ScheduleItem[] {
  const calendarItems = calendarRows
    .filter((row) => itemOccursOn(row.data, iso))
    .map((row): ScheduleItem => ({
      id: row.id,
      kind: row.data.type,
      title: row.data.title,
      date: iso,
      startTime: row.data.startTime,
      endTime: row.data.endTime,
      location: row.data.location,
      externalSource:
        row.data.type === "event" ? row.data.externalSource : undefined,
      externalUrl: row.data.type === "event" ? row.data.externalUrl : undefined,
      row,
    }));

  const dueTodos = todoRows
    .filter((row) => row.data.dueDate === iso)
    .map((row): ScheduleItem => ({
      id: row.id,
      kind: "todo",
      title: row.data.title,
      date: iso,
      row,
    }));

  return [...calendarItems, ...plannedWorkout(iso, program, today, sessions), ...dueTodos].sort((a, b) => {
    const byTime = (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99");
    if (byTime !== 0) return byTime;
    const priority = { class: 0, event: 1, workout: 2, todo: 3 };
    return priority[a.kind] - priority[b.kind];
  });
}

/** The item to edit or delete, or null when it belongs to Google Calendar or the program. */
export function editTarget(item: ScheduleItem): CalendarTarget | null {
  if (item.kind === "workout") return null;
  if (item.kind === "todo") return { kind: "todo", row: item.row as TodoRow };
  if (item.kind === "class") return { kind: "class", row: item.row as CalendarClassRow };
  return item.externalSource ? null : { kind: "event", row: item.row as CalendarEventRow };
}

const DAY_MINUTES = 24 * 60;
/** Shorter events are drawn this long, so they stay easy to tap. */
const MIN_BLOCK_MINUTES = 30;

export type TimelineEntry = {
  item: ScheduleItem;
  start: number;
  end: number;
  /** Position among events at the same time, and how many share the width. */
  lane: number;
  lanes: number;
};

/** Timed items with their place on a timeline. Overlapping ones sit side by side. */
export function layOutTimeline(items: readonly ScheduleItem[]): TimelineEntry[] {
  const entries = items
    .flatMap((item) => {
      const from = minutesFromTime(item.startTime);
      if (from === null) return [];
      const until = minutesFromTime(item.endTime) ?? from + 60;
      const start = Math.min(from, DAY_MINUTES - MIN_BLOCK_MINUTES);
      // An event that ends after midnight fills the rest of its day.
      const end = until < from ? DAY_MINUTES : Math.min(until, DAY_MINUTES);
      return [{ item, start, end: Math.max(end, start + MIN_BLOCK_MINUTES), lane: 0, lanes: 1 }];
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  let group: TimelineEntry[] = [];
  let laneEnds: number[] = [];
  const closeGroup = () => {
    for (const entry of group) entry.lanes = laneEnds.length;
    group = [];
    laneEnds = [];
  };
  for (const entry of entries) {
    if (group.length > 0 && entry.start >= Math.max(...laneEnds)) closeGroup();
    const free = laneEnds.findIndex((end) => end <= entry.start);
    entry.lane = free === -1 ? laneEnds.length : free;
    laneEnds[entry.lane] = entry.end;
    group.push(entry);
  }
  closeGroup();
  return entries;
}

/** Hours to draw: the working day, stretched to fit anything outside it. */
export function timelineHours(entries: readonly TimelineEntry[]): number[] {
  const first = Math.min(8, ...entries.map(({ start }) => Math.floor(start / 60)));
  const last = Math.max(18, ...entries.map(({ end }) => Math.ceil(end / 60)));
  return Array.from({ length: last - first }, (_, index) => first + index);
}
