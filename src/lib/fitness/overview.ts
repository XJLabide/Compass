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
  walking: number;
  sports: number;
  sportsMinutes: number;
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
  const rawHealthType = session.healthKitActivityTypeRaw?.toLowerCase().replace(/[^a-z]/g, "");
  if (session.source === "apple_health" && session.healthKitActivityOverride !== true && (rawHealthType === "walking" || rawHealthType === "walk")) {
    return "walking";
  }
  return session.activityType ?? "weight_lifting";
}

export function activityName(session: SessionDoc): string {
  if (session.source === "apple_health" && session.healthKitNameOverride !== true) {
    if (
      activityType(session) === "walking"
      && (session.name === "Apple Watch Workout" || session.sportName === "Apple Watch Workout")
    ) return "Apple Watch Walk";
    if (activityType(session) === "sports") return session.sportName ?? session.name;
  }
  return session.name;
}

const RESULT_LABELS = { win: "Won", loss: "Lost", draw: "Draw", none: "Match" } as const;

/** "Won 21-18, against Downtown Squad" */
export function matchLabel(session: SessionDoc): string | null {
  if (session.gameType !== "match") return null;
  const result = RESULT_LABELS[session.matchOutcome ?? "none"];
  return [
    session.score ? `${result} ${session.score}` : result,
    session.opponent ? `against ${session.opponent}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

export function isCompleted(session: SessionDoc): boolean {
  return session.status === undefined || session.status === "completed";
}

export function completedRows(rows: FitnessSessionRow[]): FitnessSessionRow[] {
  return rows.filter(({ session }) => isCompleted(session));
}

/**
 * Keeps linked Watch and Compass records distinct in Firestore while treating
 * a matched pair as one completed activity in summaries.
 */
export function fitnessSummaryRows(rows: FitnessSessionRow[]): FitnessSessionRow[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const consumed = new Set<string>();
  const result: FitnessSessionRow[] = [];

  for (const healthRow of rows) {
    const health = healthRow.session;
    if (
      health.source !== "apple_health"
      || health.healthKitStatus === "deleted"
      || health.healthKitLinkStatus !== "linked"
      || !health.linkedSessionId
    ) continue;
    const manual = byId.get(health.linkedSessionId);
    if (!manual || manual.session.source === "apple_health") continue;
    if (
      manual.session.linkedHealthKitWorkoutUUID
      && manual.session.linkedHealthKitWorkoutUUID !== health.healthKitWorkoutUUID
    ) continue;
    if (consumed.has(manual.id)) continue;

    consumed.add(manual.id);
    consumed.add(healthRow.id);
    const manualCompleted = isCompleted(manual.session);
    const primary = manualCompleted ? manual : healthRow;
    result.push({
      id: primary.id,
      session: {
        ...primary.session,
        sets: manual.session.sets ?? primary.session.sets,
        durationMin: manual.session.durationMin ?? health.durationMin,
        durationSeconds: manual.session.durationSeconds ?? health.durationSeconds,
        distanceKm: manual.session.distanceKm ?? health.distanceKm,
        paceMinPerKm: manual.session.paceMinPerKm ?? health.paceMinPerKm,
        caloriesBurned: manual.session.caloriesBurned ?? health.caloriesBurned,
        averageHeartRateBpm: manual.session.averageHeartRateBpm ?? health.averageHeartRateBpm,
        minHeartRateBpm: manual.session.minHeartRateBpm ?? health.minHeartRateBpm,
        maxHeartRateBpm: manual.session.maxHeartRateBpm ?? health.maxHeartRateBpm,
        linkedHealthKitWorkoutUUID: health.healthKitWorkoutUUID,
        healthKitSourceName: health.healthKitSourceName,
        healthKitSourceBundleIdentifier: health.healthKitSourceBundleIdentifier,
        healthKitSourceProductType: health.healthKitSourceProductType,
      },
    });
  }

  for (const row of rows) {
    if (consumed.has(row.id)) continue;
    if (row.session.source === "apple_health" && row.session.healthKitLinkStatus === "needs_review") continue;
    result.push(row);
  }
  return result;
}

export function weekDays(
  rows: FitnessSessionRow[],
  today: string,
  program: ProgramDoc | null,
): FitnessWeekDay[] {
  const monday = parseLocalDate(weekStart(today));
  const completedSummaryRows = fitnessSummaryRows(
    rows.filter(({ session }) => session.healthKitStatus !== "deleted"),
  );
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
      completed: completedRows(completedSummaryRows.filter(({ session }) => session.localDate === key)),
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
    walking: 0,
    sports: 0,
    sportsMinutes: 0,
  };
  for (const { session } of fitnessSummaryRows(rows)) {
    if (!isCompleted(session) || session.healthKitStatus === "deleted" || session.localDate < start || session.localDate >= end) continue;
    totals.sessions += 1;
    totals.activeMinutes += session.durationMin ?? 0;
    const type = activityType(session);
    if (type === "weight_lifting") totals.strength += 1;
    if (type === "running") {
      totals.running += 1;
      totals.runningKm += session.distanceKm ?? 0;
    }
    if (type === "walking") totals.walking += 1;
    if (type === "sports") {
      totals.sports += 1;
      totals.sportsMinutes += session.durationMin ?? 0;
    }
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
