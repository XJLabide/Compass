import {
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type FieldValue,
} from "firebase/firestore";

import { sessionPath, sessionsPath } from "@/lib/db/paths";
import type { SessionDoc } from "@/lib/db/types";

/** Threshold after which a completed session is read-only. */
export const EDIT_WINDOW_MS = 48 * 60 * 60 * 1000;

/** Row returned to the banner: the doc id paired with its data. */
export interface InProgressRow {
  id: string;
  session: SessionDoc;
}

/**
 * Fetch all `status='in_progress'` sessions for this user.
 * One-shot read (callers can subscribe separately if they want realtime).
 */
export async function findInProgressSessions(
  uid: string,
): Promise<InProgressRow[]> {
  const q = query(sessionsPath(uid), where("status", "==", "in_progress"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, session: d.data() }));
}

/**
 * Mark an in-progress session as discarded. The doc is kept (for audit) but
 * stops surfacing in the resume banner and the recent-sessions feed should
 * filter it out at render time.
 */
export async function discardInProgressSession(
  uid: string,
  sessionId: string,
): Promise<void> {
  const patch: {
    status: "discarded";
    updatedAt: FieldValue;
  } = {
    status: "discarded",
    updatedAt: serverTimestamp(),
  };
  await updateDoc(sessionPath(uid, sessionId), patch);
}

/**
 * Returns true if the given completed session is past the 48h edit window
 * and should be rendered read-only. Sessions without a `finishedAt` (e.g.
 * still in-progress) are not considered locked here.
 */
export function isPastEditWindow(
  session: Pick<SessionDoc, "status" | "finishedAt">,
  now: number = Date.now(),
): boolean {
  if (session.status !== "completed") return false;
  const ts = session.finishedAt;
  if (!ts) return false;
  const maybe = ts as unknown as { toMillis?: () => number };
  if (typeof maybe.toMillis !== "function") return false;
  let finishedMs: number;
  try {
    finishedMs = maybe.toMillis();
  } catch {
    return false;
  }
  return now - finishedMs > EDIT_WINDOW_MS;
}
