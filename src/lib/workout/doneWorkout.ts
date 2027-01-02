import type { LocalDate, SessionDoc } from "@/lib/db/types";

export interface DoneWorkout {
  id: string;
  name: string;
}

/**
 * The strength workout finished on a day, or null. Any one counts: the next
 * workout offered is the one not done for longest, so it can differ from the
 * one planned for that weekday. The planned one is preferred when there are two.
 */
export function findDoneWorkout(
  sessions: readonly { id: string; data: SessionDoc }[],
  date: LocalDate,
  plannedId?: string,
): DoneWorkout | null {
  const done = sessions.filter(
    ({ data }) =>
      data.localDate === date &&
      (data.status === undefined || data.status === "completed") &&
      (data.activityType === undefined || data.activityType === "weight_lifting") &&
      data.healthKitStatus !== "deleted",
  );
  const match = done.find(({ data }) => plannedId && data.programSessionId === plannedId) ?? done[0];
  return match ? { id: match.id, name: match.data.name } : null;
}
