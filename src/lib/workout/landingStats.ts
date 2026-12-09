import type { LoggedSet, SessionDoc } from "@/lib/db/types";
import type { RotationView } from "@/lib/workout/scheduling";

/**
 * Pure helpers that crunch already-loaded session data into the numbers shown
 * on the `/workout` landing page (Weekly Progress card + Next Up duration
 * estimate). Nothing here reads Firestore — the page subscribes once and
 * passes arrays in.
 */

export interface WeeklyStats {
  workoutsThisWeek: number;
  workoutsTarget: number | null;
  volumeThisWeekKg: number;
  volumeLastWeekKg: number;
  /** Percent change vs last week. 0 when last week was 0 (avoid Infinity). */
  volumeDeltaPct: number;
  /** Consecutive-day streak ending today OR yesterday (see streakDays logic). */
  streakDays: number;
}

/** Pull a JS Date from a Firestore Timestamp-ish value. Tolerates undefined. */
function toDate(ts: unknown): Date | null {
  if (!ts) return null;
  const t = ts as { toDate?: () => Date };
  if (typeof t.toDate === "function") {
    try {
      return t.toDate();
    } catch {
      return null;
    }
  }
  return null;
}

/** Sum of weightKg * reps over non-placeholder sets. Zero-set sessions → 0. */
export function sessionVolumeKg(session: SessionDoc): number {
  const sets = session.sets;
  if (!Array.isArray(sets) || sets.length === 0) return 0;
  let total = 0;
  for (const s of sets as LoggedSet[]) {
    if (s.placeholder) continue;
    const w = Number(s.weightKg);
    const r = Number(s.reps);
    if (!Number.isFinite(w) || !Number.isFinite(r)) continue;
    total += w * r;
  }
  return total;
}

function shiftLocalDate(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function mondayOfLocalDate(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return shiftLocalDate(key, -((date.getUTCDay() + 6) % 7));
}

/**
 * Compute the streak ending at OR JUST BEFORE today.
 *
 * Algorithm: build a Set of localDates that have at least one completed
 * session. Start walking from today (offset 0):
 *   - If today has a session, streak starts today. Walk back until a gap.
 *   - Else, if yesterday has a session, streak ended yesterday — still show
 *     its run length (this is the "I lifted hard yesterday, today is a rest
 *     day, my 4-day streak is still alive" case).
 *   - Else, streak = 0.
 */
function computeStreak(
  sessions: SessionDoc[],
  todayKey: string,
): number {
  const completedDays = new Set<string>();
  for (const s of sessions) {
    if (s.status && s.status !== "completed") continue;
    // Use the session's own localDate, falling back to the server `date`
    // timestamp if absent (legacy/seeded docs).
    let key = s.localDate;
    if (!key) {
      const d = toDate(s.date);
      if (d) key = d.toISOString().slice(0, 10);
    }
    if (key) completedDays.add(key);
  }
  if (completedDays.size === 0) return 0;

  // Decide the anchor: today if it has a session, else yesterday if it does,
  // else streak is 0.
  let anchor: string;
  if (completedDays.has(todayKey)) {
    anchor = todayKey;
  } else {
    const yesterday = shiftLocalDate(todayKey, -1);
    if (completedDays.has(yesterday)) {
      anchor = yesterday;
    } else {
      return 0;
    }
  }

  // Walk back from the anchor until we find a day with no session.
  let streak = 0;
  let cursor = anchor;
  // Cap the loop at 365 to avoid runaway in any edge case.
  for (let i = 0; i < 365; i += 1) {
    if (!completedDays.has(cursor)) break;
    streak += 1;
    cursor = shiftLocalDate(cursor, -1);
  }
  return streak;
}

/**
 * Compute weekly stats from the user's recent sessions.
 *
 * Weeks follow the Monday-starting localDate convention used across Fitness.
 * Ideally caller passes at least the last ~30 days so the previous-week delta
 * is correct. Smaller windows still work — the delta will just compare against
 * zero.
 */
export function computeWeeklyStats(
  sessions: SessionDoc[],
  options?: { now?: Date; localDate?: string; target?: number },
): WeeklyStats {
  const now = options?.now ?? new Date();
  const todayKey = options?.localDate ?? now.toISOString().slice(0, 10);
  const target = options?.target ?? null;

  const thisWeekStart = mondayOfLocalDate(todayKey);
  const lastWeekStart = shiftLocalDate(thisWeekStart, -7);

  let workoutsThisWeek = 0;
  let volumeThisWeekKg = 0;
  let volumeLastWeekKg = 0;

  for (const s of sessions) {
    if (s.status && s.status !== "completed") continue;
    const key = s.localDate || toDate(s.startedAt)?.toISOString().slice(0, 10) || toDate(s.date)?.toISOString().slice(0, 10);
    if (!key) continue;

    if (key >= thisWeekStart && key <= todayKey) {
      workoutsThisWeek += 1;
      volumeThisWeekKg += sessionVolumeKg(s);
    } else if (key >= lastWeekStart && key < thisWeekStart) {
      volumeLastWeekKg += sessionVolumeKg(s);
    }
  }

  let volumeDeltaPct = 0;
  if (volumeLastWeekKg > 0) {
    volumeDeltaPct =
      ((volumeThisWeekKg - volumeLastWeekKg) / volumeLastWeekKg) * 100;
  } else if (volumeThisWeekKg > 0) {
    // From-zero growth is undefined as a percentage; show 100% as the
    // user-friendly "all new" indicator rather than Infinity.
    volumeDeltaPct = 100;
  }

  const streakDays = computeStreak(sessions, todayKey);

  return {
    workoutsThisWeek,
    workoutsTarget: target,
    volumeThisWeekKg,
    volumeLastWeekKg,
    volumeDeltaPct,
    streakDays,
  };
}

/**
 * Estimate how long the upcoming session will take.
 *
 * Strategy:
 *   1. Look at the last few completed sessions for the same `programSessionId`
 *      and median their actual durations (finishedAt - startedAt, or the
 *      `durationMin` field if persisted).
 *   2. If we have no history, fall back to `sets * 90s` as a rough heuristic.
 *      The 90s figure assumes ~60s of work + ~30s rest per set, which lands
 *      in the ballpark of typical hypertrophy work.
 */
export function estimateSessionMinutes(
  rotation: RotationView,
  pastSessions: SessionDoc[],
  programSessionId: string,
): number {
  // Find the matching slot to total up planned sets for the fallback path.
  const slot = rotation.slots.find((s) => s.session.id === programSessionId);
  const plannedSetCount = slot
    ? slot.session.exercises.reduce(
        (acc, ex) => acc + Math.max(0, ex.targetSets || 0),
        0,
      )
    : 0;
  const heuristicMin = Math.max(1, Math.round((plannedSetCount * 90) / 60));

  // Pull historical durations for this slot.
  const durations: number[] = [];
  for (const s of pastSessions) {
    if (s.programSessionId !== programSessionId) continue;
    if (s.status && s.status !== "completed") continue;
    if (typeof s.durationMin === "number" && Number.isFinite(s.durationMin)) {
      durations.push(s.durationMin);
      continue;
    }
    const started = toDate(s.startedAt);
    const finished = toDate(s.finishedAt);
    if (started && finished && finished > started) {
      const min = (finished.getTime() - started.getTime()) / 60_000;
      if (min > 0 && min < 600) durations.push(min); // sanity cap 10h
    }
  }

  if (durations.length === 0) {
    return heuristicMin;
  }

  // Median across the last 5 (newest first if input is sorted; we sort here
  // defensively to be order-independent).
  const recent = durations.slice(0, 5).sort((a, b) => a - b);
  const mid = Math.floor(recent.length / 2);
  const median =
    recent.length % 2 === 0
      ? (recent[mid - 1] + recent[mid]) / 2
      : recent[mid];
  return Math.max(1, Math.round(median));
}
