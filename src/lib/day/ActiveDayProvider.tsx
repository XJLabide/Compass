"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  deleteField,
  serverTimestamp,
  writeBatch,
  type WriteBatch,
} from "firebase/firestore";

import { useUserData } from "@/lib/data/UserDataProvider";
import { dailyPath, profilePath } from "@/lib/db/paths";
import type { DailyPriority } from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { getFirebaseDb } from "@/lib/firebase";
import { stagePriorities } from "@/lib/today/priorities";
import { computeLocalDate } from "@/lib/workout/scheduling";

/** "pending" is saved on this device and waiting to sync; "busy" was a repeat tap. */
export type DayChangeResult = "saved" | "pending" | "failed" | "busy";

type ActiveDayContextValue = {
  activeDate: string;
  actualDate: string;
  timezone: string;
  hasActiveDay: boolean;
  isCarriedOver: boolean;
  /** Start the actual date, optionally storing its priorities in the same write. */
  startDay: (options?: { priorities?: DailyPriority[] }) => Promise<DayChangeResult>;
  /** Close the active day together with everything `stageReview` adds to the batch. */
  closeDay: (stageReview: (batch: WriteBatch) => void) => Promise<DayChangeResult>;
  /** Undo closing a day: clear its review time and make it active again. */
  reopenDay: (date: string) => Promise<DayChangeResult>;
  saving: boolean;
  error: string | null;
};

const ActiveDayContext = createContext<ActiveDayContextValue | null>(null);

export function ActiveDayProvider({ children }: { children: ReactNode }) {
  const { uid, profile, effectiveProfile } = useUserData();
  const timezone = effectiveProfile?.timezone ?? "UTC";
  const [now, setNow] = useState<Date>(() => new Date());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const actualDate = useMemo(() => computeLocalDate(now, timezone), [now, timezone]);
  const activeDate = profile?.activeDayDate || actualDate;
  const hasActiveDay = Boolean(profile?.activeDayDate);
  const isCarriedOver = hasActiveDay && activeDate < actualDate;

  const savingRef = useRef(false);
  const commitDayChange = useCallback(
    async (
      failureMessage: string,
      stage: (batch: WriteBatch) => void,
    ): Promise<DayChangeResult> => {
      if (savingRef.current) return "busy";
      savingRef.current = true;
      setSaving(true);
      setError(null);
      try {
        const batch = writeBatch(getFirebaseDb());
        stage(batch);
        const write = batch.commit();
        // Also covers a rejection that arrives after the change counted as pending.
        write.catch(() => setError(failureMessage));
        return await waitForWriteAcknowledgement(write);
      } catch {
        setError(failureMessage);
        return "failed";
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [],
  );

  const startDay = useCallback(
    async (options: { priorities?: DailyPriority[] } = {}) => {
      if (!uid) return "failed" as const;
      const { priorities } = options;
      return commitDayChange("Couldn't start your day. Try again.", (batch) => {
        batch.set(
          profilePath(uid),
          { activeDayDate: actualDate, updatedAt: serverTimestamp() },
          { merge: true },
        );
        if (priorities) stagePriorities(batch, uid, actualDate, priorities);
      });
    },
    [actualDate, commitDayChange, uid],
  );

  const closeDay = useCallback(
    async (stageReview: (batch: WriteBatch) => void) => {
      if (!uid) return "failed" as const;
      return commitDayChange("Couldn't end the day. Try again.", (batch) => {
        stageReview(batch);
        batch.set(
          profilePath(uid),
          { activeDayDate: deleteField(), updatedAt: serverTimestamp() },
          { merge: true },
        );
      });
    },
    [commitDayChange, uid],
  );

  const reopenDay = useCallback(
    async (date: string) => {
      if (!uid) return "failed" as const;
      return commitDayChange("Couldn't reopen the day. Try again.", (batch) => {
        batch.set(
          dailyPath(uid, date),
          {
            localDate: date,
            reviewedAt: deleteField(),
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
        batch.set(
          profilePath(uid),
          { activeDayDate: date, updatedAt: serverTimestamp() },
          { merge: true },
        );
      });
    },
    [commitDayChange, uid],
  );

  const value = useMemo<ActiveDayContextValue>(
    () => ({
      activeDate,
      actualDate,
      timezone,
      hasActiveDay,
      isCarriedOver,
      startDay,
      closeDay,
      reopenDay,
      saving,
      error,
    }),
    [activeDate, actualDate, closeDay, error, hasActiveDay, isCarriedOver, reopenDay, saving, startDay, timezone],
  );

  return (
    <ActiveDayContext.Provider value={value}>
      {children}
    </ActiveDayContext.Provider>
  );
}

export function useActiveDay(): ActiveDayContextValue {
  const value = useContext(ActiveDayContext);
  if (!value) {
    throw new Error("useActiveDay must be used inside ActiveDayProvider");
  }
  return value;
}
