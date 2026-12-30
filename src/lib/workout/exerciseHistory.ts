import type { LoggedSet, SessionDoc } from "@/lib/db/types";
import { epleyE1RM } from "@/lib/pr";
import { isPlaceholderSet } from "@/lib/workout/placeholderSet";
import { toMillis } from "@/lib/workout/prefill";

/** One finished workout that included the exercise. */
export interface ExerciseHistoryEntry {
  sessionId: string;
  session: SessionDoc;
  /** Its best set: the highest estimated one-rep max, then the most reps. */
  best: LoggedSet;
  /** Estimated one-rep max of that set. 0 for bodyweight sets. */
  maxKg: number;
  /** Beat everything before it in this history. */
  isBest: boolean;
}

function bestSet(sets: LoggedSet[], exerciseId: string): LoggedSet | null {
  let best: LoggedSet | null = null;
  for (const set of sets) {
    if (set.exerciseId !== exerciseId || set.reps <= 0 || isPlaceholderSet(set)) continue;
    const gain = best
      ? epleyE1RM(set.weightKg, set.reps) - epleyE1RM(best.weightKg, best.reps)
      : 1;
    if (gain > 0 || (gain === 0 && best && set.reps > best.reps)) best = set;
  }
  return best;
}

/** The workouts that included an exercise, newest first. */
export function exerciseHistory(
  sessions: { id: string; session: SessionDoc }[],
  exerciseId: string,
): ExerciseHistoryEntry[] {
  let highest = 0;
  return sessions
    .flatMap(({ id, session }) => {
      const best = bestSet(session.sets ?? [], exerciseId);
      return best
        ? [{ sessionId: id, session, best, maxKg: epleyE1RM(best.weightKg, best.reps) }]
        : [];
    })
    .sort((a, b) => (toMillis(a.session.date) ?? 0) - (toMillis(b.session.date) ?? 0))
    .map((entry) => {
      const isBest = entry.maxKg > highest;
      highest = Math.max(highest, entry.maxKg);
      return { ...entry, isBest };
    })
    .reverse();
}
