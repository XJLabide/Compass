import { runTransaction, serverTimestamp } from "firebase/firestore";

import type { ProgramTemplate } from "@/lib/data/programTemplates";
import { programPath } from "@/lib/db/paths";
import type { ProgramDoc, ProgramSession } from "@/lib/db/types";

/** A new program from a ready-made one, or a blank one to fill in. */
export function newProgram(template?: ProgramTemplate): ProgramDoc {
  const now = serverTimestamp() as unknown as ProgramDoc["createdAt"];
  return {
    name: template?.name ?? "My Program",
    sessions: template?.sessions ?? [
      { id: `session-${Date.now().toString(36)}`, name: "Day 1", exercises: [] },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Saves the first program. It asks the server first, because a program that
 * could not be loaded looks the same as none, and must not be replaced.
 */
export async function chooseFirstProgram(uid: string, template?: ProgramTemplate): Promise<void> {
  // A transaction waits for the connection to come back instead of failing.
  if (!navigator.onLine) throw new Error("offline");
  const ref = programPath(uid);
  const db = ref.firestore;
  await runTransaction(db, async (transaction) => {
    if ((await transaction.get(ref)).exists()) throw new Error("There is already a program.");
    transaction.set(ref, newProgram(template));
  });
}

function joined(words: string[]): string {
  return words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** The workouts of a program, with "Push A" and "Push B" as "Push A and B". */
export function workoutGroups(sessions: ProgramSession[]): { name: string; exercises: string }[] {
  const groups = new Map<string, { letters: string[]; counts: number[] }>();
  for (const { name, exercises } of sessions) {
    const [, base, letter] = /^(.+) ([A-Z])$/.exec(name) ?? [null, name, null];
    const group = groups.get(base!) ?? { letters: [], counts: [] };
    if (letter) group.letters.push(letter);
    group.counts.push(exercises.length);
    groups.set(base!, group);
  }
  return Array.from(groups, ([base, { letters, counts }]) => {
    const [low, high] = [Math.min(...counts), Math.max(...counts)];
    return {
      name: letters.length > 0 ? `${base} ${joined(letters)}` : base,
      exercises: `${low === high ? low : `${low} to ${high}`} exercises`,
    };
  });
}
