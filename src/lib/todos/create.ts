import { addDoc, serverTimestamp } from "firebase/firestore";

import { todosPath } from "@/lib/db/paths";
import type { LocalDate, TodoDoc, TodoRecurrence } from "@/lib/db/types";

export interface NewTodo {
  title: string;
  dueDate?: LocalDate;
  recurrence?: TodoRecurrence;
}

/** Add an open todo. Offline, it is on this device at once and syncs later. */
export function createTodo(uid: string, { title, dueDate, recurrence }: NewTodo) {
  const payload: Record<string, unknown> = {
    title: title.trim(),
    done: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  // Firestore refuses undefined, so unset fields are left out.
  if (dueDate) payload.dueDate = dueDate;
  if (recurrence && recurrence !== "none") payload.recurrence = recurrence;
  return addDoc(todosPath(uid), payload as unknown as TodoDoc);
}
