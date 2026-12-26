"use client";

import { useCallback, useRef, useState } from "react";

import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";

/** Long enough to swallow the second tap of an accidental double tap. */
const MIN_LOCK_MS = 350;

const NO_KEYS: ReadonlySet<string> = new Set();

/**
 * Runs Firestore writes one at a time per key, so a double tap cannot save
 * twice, and turns every failure (including one that arrives after going
 * offline) into a message to show beside the control.
 */
export function useGuardedAction(failureMessage: string) {
  const locks = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(NO_KEYS);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (key: string, start: () => Promise<unknown>): Promise<boolean> => {
      if (locks.current.has(key)) return false;
      locks.current.add(key);
      setBusy(new Set(locks.current));
      setError(null);
      try {
        const write = start();
        write.catch(() => setError(failureMessage));
        await Promise.all([
          waitForWriteAcknowledgement(write),
          new Promise((resolve) => window.setTimeout(resolve, MIN_LOCK_MS)),
        ]);
        return true;
      } catch {
        setError(failureMessage);
        return false;
      } finally {
        locks.current.delete(key);
        setBusy(new Set(locks.current));
      }
    },
    [failureMessage],
  );

  return { busy, error, run };
}
