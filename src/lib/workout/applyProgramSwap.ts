import { serverTimestamp, updateDoc } from "firebase/firestore";

import { programPath } from "@/lib/db/paths";
import type { PlannedExercise, ProgramDoc, ProgramSession } from "@/lib/db/types";
import { getMasterExercise } from "@/lib/workout/exerciseSubs";

export function programPlansEqual(left: PlannedExercise[], right: PlannedExercise[]): boolean {
  const normalize = (plan: PlannedExercise[]) => [...plan].sort((a, b) => a.order - b.order).map((item) => ({
    exerciseId: item.exerciseId,
    name: item.name,
    targetSets: item.targetSets,
    repRangeLow: item.repRangeLow,
    repRangeHigh: item.repRangeHigh,
    notes: item.notes ?? "",
  }));
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}

export async function applyProgramPlan(args: {
  uid: string;
  program: ProgramDoc;
  sessionId: string;
  exercises: PlannedExercise[];
}): Promise<void> {
  const { uid, program, sessionId, exercises } = args;
  if (!program.sessions.some((item) => item.id === sessionId)) return;
  const sessions = program.sessions.map((item) => item.id === sessionId ? { ...item, exercises } : item);
  await updateDoc(programPath(uid), { sessions, updatedAt: serverTimestamp() });
}
