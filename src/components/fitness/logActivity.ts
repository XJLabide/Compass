import { doc, serverTimestamp, setDoc } from "firebase/firestore";

import { sessionsPath } from "@/lib/db/paths";
import type { LocalDate, SessionDoc } from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";

/** Saves a finished run or sport. Fields left undefined are not stored. */
export async function logActivity(
  uid: string,
  date: LocalDate,
  activity: Partial<SessionDoc>,
): Promise<void> {
  const session = {
    localDate: date,
    originalLocalDate: date,
    source: "compass",
    status: "completed",
    sets: [],
    ...activity,
    date: serverTimestamp(),
    startedAt: serverTimestamp(),
    finishedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const stored = Object.fromEntries(
    Object.entries(session).filter(([, value]) => value !== undefined),
  );
  await waitForWriteAcknowledgement(
    setDoc(doc(sessionsPath(uid)), stored as unknown as SessionDoc),
  );
}

export const optionalNumber = (value: string) => parseFloat(value) || undefined;
export const optionalText = (value: string) => value.trim() || undefined;
