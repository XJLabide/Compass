import { addDoc, serverTimestamp } from "firebase/firestore";

import { routinesPath } from "@/lib/db/paths";
import type { RoutineDoc } from "@/lib/db/types";

export type NewRoutine = Pick<RoutineDoc, "name" | "weekdays"> & { timeBlock: string };

/** Add a routine. Offline, it is on this device at once and syncs later. */
export function createRoutine(uid: string, { name, weekdays, timeBlock }: NewRoutine) {
  return addDoc(routinesPath(uid), {
    name: name.trim(),
    weekdays: [...weekdays].sort(),
    active: true,
    done: {},
    timeBlock,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } as unknown as RoutineDoc);
}
