import type { FitnessActivityType, ProgramDoc, SessionDoc } from "@/lib/db/types";
import { getTodayScheduled } from "@/lib/workout/scheduling";

export type FitnessSessionRow = { id: string; session: SessionDoc };

export type FitnessWeekDay = {
  date: string;
  day: string;
  completed: FitnessSessionRow[];
  inProgress: FitnessSessionRow[];
  plannedName: string | null;
  plannedSessionId: string | null;
};

export type FitnessWeekTotals = {
  sessions: number;
  activeMinutes: number;
  runningKm: number;
  strength: number;
  running: number;
  sports: number;
};

const DAY_MS = 86_400_000;

function parseLocalDate(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatLocalDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function weekStart(date: string): string {
  const parsed = parseLocalDate(date);
  const offset = (parsed.getUTCDay() + 6) % 7;
  return formatLocalDate(new Date(parsed.getTime() - offset * DAY_MS));
}

export function activityType(session: SessionDoc): FitnessActivityType {
  return session.activityType ?? "weight_lifting";
}

export function isCompleted(session: SessionDoc): boolean {
  return session.status === undefined || session.status === "completed";
}

export function completedRows(rows: FitnessSessionRow[]): FitnessSessionRow[] {
  return rows.filter(({ session }) => isCompleted(session));
}

export function weekDays(
  rows: FitnessSessionRow[],
  today: string,
  program: ProgramDoc | null,
): FitnessWeekDay[] {
  const monday = parseLocalDate(weekStart(today));
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday.getTime() + index * DAY_MS);
    const key = formatLocalDate(date);
    const dayRows = rows.filter(({ session }) => session.localDate === key);
    const dayIndex = String(date.getUTCDay());
    let plannedSession: ProgramDoc["sessions"][number] | null = null;
    if (program) {
      if (program.schedule && Object.prototype.hasOwnProperty.call(program.schedule, dayIndex)) {
        const id = program.schedule[dayIndex];
        plannedSession = id ? program.sessions.find((session) => session.id === id) ?? null : null;
      } else {
        const scheduled = getTodayScheduled(program, date.getUTCDay());
        if (scheduled.kind === "session") plannedSession = scheduled.session;
      }
    }
    return {
      date: key,
      day: new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(date),
      completed: completedRows(dayRows.filter(({ session }) => session.healthKitStatus !== "deleted")),
      inProgress: dayRows.filter(({ session }) => session.status === "in_progress"),
      plannedName: plannedSession?.name ?? null,
      plannedSessionId: plannedSession?.id ?? null,
    };
  });
}

export function weekTotals(rows: FitnessSessionRow[], start: string): FitnessWeekTotals {
  const end = formatLocalDate(new Date(parseLocalDate(start).getTime() + 7 * DAY_MS));
  const totals: FitnessWeekTotals = {
    sessions: 0,
    activeMinutes: 0,
    runningKm: 0,
    strength: 0,
    running: 0,
    sports: 0,
  };
  for (const { session } of rows) {
    if (!isCompleted(session) || session.healthKitStatus === "deleted" || session.localDate < start || session.localDate >= end) continue;
    totals.sessions += 1;
    totals.activeMinutes += session.durationMin ?? 0;
    const type = activityType(session);
    if (type === "weight_lifting") totals.strength += 1;
    if (type === "running") {
      totals.running += 1;
      totals.runningKm += session.distanceKm ?? 0;
    }
    if (type === "sports") totals.sports += 1;
  }
  totals.runningKm = Math.round(totals.runningKm * 10) / 10;
  return totals;
}

export function fourWeekTrend(rows: FitnessSessionRow[], today: string) {
  const current = parseLocalDate(weekStart(today));
  return Array.from({ length: 4 }, (_, index) => {
    const start = formatLocalDate(new Date(current.getTime() - (3 - index) * 7 * DAY_MS));
    return { start, ...weekTotals(rows, start) };
  });
}
