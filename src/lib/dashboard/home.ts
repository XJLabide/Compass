import type {
  DailyDoc,
  Exercise,
  LocalDate,
  MuscleGroup,
  ProgramDoc,
  SessionDoc,
  UnitSystem,
} from "@/lib/db/types";
import { hasDailyLog } from "@/lib/day/dailyLog";
import { addDaysIso, dowOfIso } from "@/lib/routines/helpers";
import { daysBetween } from "@/lib/today/dates";
import { getTodayScheduled } from "@/lib/workout/scheduling";
import { kgToDisplay, lbToKg } from "@/lib/workout/units";

/** The activity grid looks back furthest, so Home loads this many days. */
export const HOME_WINDOW_DAYS = 84;

// ---------------------------------------------------------------------------
// Streak
// ---------------------------------------------------------------------------

const STREAK_WINDOW_DAYS = 60;

export interface Streak {
  /** Days in a row up to today. */
  current: number;
  /** Days in a row up to yesterday, while today is not logged yet. */
  upToYesterday: number;
  /** Longest run in the last 60 days. */
  best: number;
  /** The last 14 days, oldest first. */
  recentDays: { date: LocalDate; isLogged: boolean }[];
}

export function buildStreak(daily: readonly DailyDoc[], today: LocalDate): Streak {
  const start = addDaysIso(today, -STREAK_WINDOW_DAYS);
  const logged = new Set(
    daily
      .filter((day) => day.localDate >= start && hasDailyLog(day))
      .map(({ localDate }) => localDate),
  );
  const runEndingOn = (date: LocalDate) => {
    let length = 0;
    while (logged.has(addDaysIso(date, -length))) length += 1;
    return length;
  };
  return {
    current: runEndingOn(today),
    upToYesterday: logged.has(today) ? 0 : runEndingOn(addDaysIso(today, -1)),
    best: Math.max(0, ...[...logged].map(runEndingOn)),
    recentDays: Array.from({ length: 14 }, (_, index) => {
      const date = addDaysIso(today, index - 13);
      return { date, isLogged: logged.has(date) };
    }),
  };
}

// ---------------------------------------------------------------------------
// This week
// ---------------------------------------------------------------------------

/** Workouts planned in a week, or null without a program. */
export function countPlannedSessions(program: ProgramDoc | null): number | null {
  if (!program || program.sessions.length === 0) return null;
  return [0, 1, 2, 3, 4, 5, 6].filter(
    (weekday) => getTodayScheduled(program, weekday).kind === "session",
  ).length;
}

const CONSISTENCY_DAYS = 14;
const SLEEP_FLOOR_HOURS = 7;

/** On how many of the last 14 days each thing happened. */
export function buildConsistency(
  daily: readonly DailyDoc[],
  today: LocalDate,
  proteinTargetG: number,
) {
  const start = addDaysIso(today, -(CONSISTENCY_DAYS - 1));
  const days = daily.filter(({ localDate }) => localDate >= start && localDate <= today);
  const count = (test: (day: DailyDoc) => boolean) => days.filter(test).length;
  return {
    days: CONSISTENCY_DAYS,
    proteinLogged: count((day) => (day.proteinG ?? 0) > 0),
    /** Null without a target. */
    proteinTargetHit:
      proteinTargetG > 0 ? count((day) => (day.proteinG ?? 0) >= proteinTargetG) : null,
    sleptEnough: count((day) => (day.sleepHours ?? 0) >= SLEEP_FLOOR_HOURS),
    sleepLogged: count((day) => day.sleepHours !== undefined),
  };
}

// ---------------------------------------------------------------------------
// Bodyweight goal
// ---------------------------------------------------------------------------

const GOAL_WINDOW_DAYS = 28;
const MIN_WEIGH_INS = 3;
const ON_TARGET_TOLERANCE = 0.25;

export interface WeightPace {
  label: "On track" | "Under pace" | "Over pace" | "Away from your goal";
  /** Both in the display unit, per week. */
  actual: number;
  target: number;
}

/** Least squares slope in kg per day, or null when all points share a day. */
function slopeKgPerDay(points: { day: number; kg: number }[]): number | null {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const meanDay = mean(points.map(({ day }) => day));
  const meanKg = mean(points.map(({ kg }) => kg));
  let numerator = 0;
  let denominator = 0;
  for (const { day, kg } of points) {
    numerator += (day - meanDay) * (kg - meanKg);
    denominator += (day - meanDay) ** 2;
  }
  return denominator === 0 ? null : numerator / denominator;
}

function paceLabel(actual: number, target: number): WeightPace["label"] {
  if (actual * target < 0) return "Away from your goal";
  const isOnTrack =
    target === 0
      ? Math.abs(actual) <= ON_TARGET_TOLERANCE
      : Math.abs(actual - target) / Math.abs(target) <= ON_TARGET_TOLERANCE;
  if (isOnTrack) return "On track";
  return actual === 0 || Math.abs(actual) < Math.abs(target) ? "Under pace" : "Over pace";
}

/** The last four weeks of weigh-ins against the weekly goal in the profile. */
export function buildWeightPace(
  daily: readonly DailyDoc[],
  today: LocalDate,
  weeklyGainLb: number,
  unitSystem: UnitSystem,
): WeightPace | null {
  const start = addDaysIso(today, -GOAL_WINDOW_DAYS);
  const points = daily.flatMap(({ localDate, bodyweightKg }) =>
    localDate >= start && typeof bodyweightKg === "number"
      ? [{ day: daysBetween(start, localDate), kg: bodyweightKg }]
      : [],
  );
  if (points.length < MIN_WEIGH_INS) return null;
  const slope = slopeKgPerDay(points);
  if (slope === null) return null;
  const actual = kgToDisplay(slope * 7, unitSystem);
  const target = kgToDisplay(lbToKg(weeklyGainLb), unitSystem);
  return { label: paceLabel(actual, target), actual, target };
}

// ---------------------------------------------------------------------------
// Activity and training
// ---------------------------------------------------------------------------

export type ActivityKind = "nothing" | "log" | "workout" | "both";

/**
 * Twelve weeks of days, in columns that start on Sunday. Days outside the
 * window are null.
 */
export function buildActivityWeeks(
  daily: readonly DailyDoc[],
  sessions: readonly SessionDoc[],
  today: LocalDate,
): ({ date: LocalDate; kind: ActivityKind } | null)[][] {
  const logged = new Set(daily.filter(hasDailyLog).map(({ localDate }) => localDate));
  const trained = new Set(
    sessions.filter(({ status }) => status !== "discarded").map(({ localDate }) => localDate),
  );
  const first = addDaysIso(today, -(HOME_WINDOW_DAYS - 1));
  const firstSunday = addDaysIso(first, -dowOfIso(first));
  const weekCount = Math.floor(daysBetween(firstSunday, today) / 7) + 1;
  return Array.from({ length: weekCount }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => {
      const date = addDaysIso(firstSunday, week * 7 + day);
      if (date < first || date > today) return null;
      const kind = trained.has(date)
        ? logged.has(date)
          ? "both"
          : "workout"
        : logged.has(date)
          ? "log"
          : "nothing";
      return { date, kind };
    }),
  );
}

export const MUSCLE_WINDOW_DAYS = 30;

/** Weight times reps per muscle over the last 30 days, in kg. */
export function buildMuscleVolumes(
  sessions: readonly SessionDoc[],
  exercises: ReadonlyMap<string, Pick<Exercise, "primaryMuscle">>,
  today: LocalDate,
): Map<MuscleGroup, number> {
  const start = addDaysIso(today, -(MUSCLE_WINDOW_DAYS - 1));
  const volumes = new Map<MuscleGroup, number>();
  for (const { localDate, status, sets } of sessions) {
    if (localDate < start || status === "discarded") continue;
    for (const { exerciseId, weightKg, reps } of sets ?? []) {
      const muscle = exercises.get(exerciseId)?.primaryMuscle ?? "other";
      const volume = (weightKg ?? 0) * (reps ?? 0);
      volumes.set(muscle, (volumes.get(muscle) ?? 0) + volume);
    }
  }
  return volumes;
}
