import { runTransaction, serverTimestamp } from "firebase/firestore";
import { sessionPath } from "@/lib/db/paths";
import type { LoggedSet } from "@/lib/db/types";

export type SetOperation =
  | { id: string; kind: "add"; set: LoggedSet };

export function setIdentity(set: LoggedSet): string {
  return set.clientId ?? `order:${set.order}`;
}

function sameValues(a: LoggedSet, b: LoggedSet): boolean {
  return a.exerciseId === b.exerciseId && a.weightKg === b.weightKg &&
    a.reps === b.reps && a.rpe === b.rpe && a.placeholder === b.placeholder;
}

export function applySetOperations(sets: LoggedSet[], operations: SetOperation[]): LoggedSet[] {
  let result = [...sets];
  for (const operation of operations) {
    if (!result.some((set) => setIdentity(set) === setIdentity(operation.set))) {
      result.push(operation.set);
    }
  }
  return result;
}

export function readSetOperations(uid: string, sessionId: string): SetOperation[] {
  try {
    const stored = localStorage.getItem(`fitness-sets:${uid}:${sessionId}`);
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    return Array.isArray(parsed) ? parsed as SetOperation[] : [];
  } catch {
    return [];
  }
}

export function writeSetOperations(uid: string, sessionId: string, operations: SetOperation[]): void {
  const key = `fitness-sets:${uid}:${sessionId}`;
  if (operations.length === 0) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(operations));
}

export class SetConflictError extends Error {
  constructor(message = "This workout has already been finished or discarded elsewhere.") { super(message); }
}

/** Transactions merge append-only set operations and deduplicate by stable set identity. */
export async function syncSetOperations(
  uid: string,
  sessionId: string,
  operations: SetOperation[],
): Promise<void> {
  if (operations.length === 0) return;
  const ref = sessionPath(uid, sessionId);
  await runTransaction(ref.firestore, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new SetConflictError("This workout no longer exists on the server. Your pending sets are still saved on this iPhone.");
    const session = snapshot.data();
    if (session.status !== "in_progress") throw new SetConflictError();
    let sets = [...(session.sets ?? [])];
    for (const operation of operations) {
      if (sets.some((set) => setIdentity(set) === setIdentity(operation.set))) continue;
      const order = sets.reduce((max, set) => Math.max(max, set.order), -1) + 1;
      sets.push({ ...operation.set, order });
    }
    transaction.update(ref, { sets, updatedAt: serverTimestamp() });
  });
}

export async function updateSetOnline(
  uid: string,
  sessionId: string,
  before: LoggedSet,
  next: LoggedSet,
): Promise<void> {
  const ref = sessionPath(uid, sessionId);
  await runTransaction(ref.firestore, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists() || snapshot.data().status !== "in_progress") throw new SetConflictError();
    const sets = [...(snapshot.data().sets ?? [])];
    const index = sets.findIndex((set) => setIdentity(set) === setIdentity(before));
    if (index < 0 || !sameValues(sets[index], before)) throw new Error("This set changed on the server. Refresh the workout before trying again.");
    sets[index] = { ...next, order: sets[index].order };
    transaction.update(ref, { sets, updatedAt: serverTimestamp() });
  });
}

export async function deleteSetOnline(
  uid: string,
  sessionId: string,
  before: LoggedSet,
): Promise<void> {
  const ref = sessionPath(uid, sessionId);
  await runTransaction(ref.firestore, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists() || snapshot.data().status !== "in_progress") throw new SetConflictError();
    const sets = [...(snapshot.data().sets ?? [])];
    const index = sets.findIndex((set) => setIdentity(set) === setIdentity(before));
    if (index < 0 || !sameValues(sets[index], before)) throw new Error("This set changed on the server. Refresh the workout before trying again.");
    sets.splice(index, 1);
    transaction.update(ref, { sets, updatedAt: serverTimestamp() });
  });
}
