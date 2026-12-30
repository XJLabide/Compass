import type { ProgramDoc, SessionDoc } from "@/lib/db/types";
import { getRotationView, type RotationView } from "./scheduling";

function toDate(timestamp: unknown): Date | null {
  const value = timestamp as { toDate?: () => Date } | null | undefined;
  try {
    return value?.toDate?.() ?? null;
  } catch {
    return null;
  }
}

const normalize = (name: string | undefined) => (name ?? "").trim().toLowerCase();

/**
 * Which program workout comes next: the one not done for the longest time.
 * A workout logged before the program had ids is matched by its name.
 */
export function getNextWorkout(
  program: ProgramDoc | null,
  /** Newest first. */
  sessions: readonly SessionDoc[],
): RotationView {
  const lastDone = new Map<string, Date>();
  const slots = program?.sessions ?? [];
  const slotIds = new Set(slots.map(({ id }) => id));
  const idByName = new Map<string, string>();
  for (const { id, name } of slots) {
    const key = normalize(name);
    if (key && !idByName.has(key)) idByName.set(key, id);
  }

  for (const session of sessions) {
    if (session.status && session.status !== "completed") continue;
    if (session.activityType && session.activityType !== "weight_lifting") continue;
    const { programSessionId } = session;
    const slotId =
      programSessionId && slotIds.has(programSessionId)
        ? programSessionId
        : idByName.get(normalize(session.name));
    if (!slotId || lastDone.has(slotId)) continue;
    const doneAt =
      toDate(session.startedAt) ??
      toDate(session.finishedAt) ??
      toDate(session.date) ??
      toDate(session.createdAt);
    if (doneAt) lastDone.set(slotId, doneAt);
  }
  return getRotationView(program, lastDone);
}
