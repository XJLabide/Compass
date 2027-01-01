import type { LocalDate } from "@/lib/db/types";

const DAY_MS = 86_400_000;

function atNoonUtc(iso: LocalDate): Date {
  return new Date(`${iso}T12:00:00Z`);
}

/** Format a local date. It has no time zone of its own, so it is read as UTC. */
function format(iso: LocalDate, options: Intl.DateTimeFormatOptions): string {
  const date = atNoonUtc(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(date);
}

/** "Saturday, Dec 26" */
export function longDate(iso: LocalDate): string {
  return format(iso, { weekday: "long", month: "short", day: "numeric" });
}

/** "Sat, Dec 26", where the long form would not fit. */
export function shortDate(iso: LocalDate): string {
  return format(iso, { weekday: "short", month: "short", day: "numeric" });
}

/** "Dec 26" */
export function monthDay(iso: LocalDate): string {
  return format(iso, { month: "short", day: "numeric" });
}

/** Whole days from one local date to another; negative when `to` is earlier. */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  return Math.round((atNoonUtc(to).getTime() - atNoonUtc(from).getTime()) / DAY_MS);
}

/** "Friday" while that is unambiguous, otherwise "Friday, Dec 18". */
export function dayName(iso: LocalDate, relativeTo: LocalDate): string {
  return Math.abs(daysBetween(relativeTo, iso)) < 7
    ? format(iso, { weekday: "long" })
    : longDate(iso);
}

function countDays(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/** "3 days late" */
export function lateLabel(dueDate: LocalDate, today: LocalDate): string {
  return `${countDays(daysBetween(dueDate, today))} late`;
}

/** "3 days late", "Today", "Tomorrow", "Fri, Jan 8", or with its year when far ahead. */
export function dueLabel(dueDate: LocalDate, today: LocalDate): string {
  const days = daysBetween(today, dueDate);
  if (days < 0) return lateLabel(dueDate, today);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return days > 300 ? `${monthDay(dueDate)}, ${dueDate.slice(0, 4)}` : shortDate(dueDate);
}

/** "20 days left", "due today", or "3 days late" */
export function timeLeftLabel(deadline: LocalDate, today: LocalDate): string {
  const days = daysBetween(today, deadline);
  if (days === 0) return "due today";
  return days > 0 ? `${countDays(days)} left` : lateLabel(deadline, today);
}
