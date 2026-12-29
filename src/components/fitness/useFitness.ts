"use client";

import {
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { fitnessHealthMetricPath, sessionsPath } from "@/lib/db/paths";
import type {
  FitnessHealthMetricsDoc,
  LocalDate,
  PlannedExercise,
  SessionDoc,
} from "@/lib/db/types";
import type { FitnessSessionRow } from "@/lib/fitness/overview";

const RECENT_LIMIT = 250;

/** Recent sessions of every kind, newest first. `rows` is null while they load. */
export function useSessions(uid: string | null) {
  const [state, setState] = useState<{ rows: FitnessSessionRow[] | null; failed: boolean }>({
    rows: null,
    failed: false,
  });
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(sessionsPath(uid), orderBy("date", "desc"), limit(RECENT_LIMIT)),
      (snapshot) =>
        setState({
          rows: snapshot.docs.map((entry) => ({ id: entry.id, session: entry.data() })),
          failed: false,
        }),
      () => setState({ rows: [], failed: true }),
    );
  }, [uid]);
  return state;
}

function toMillis(timestamp: unknown): number {
  const value = timestamp as { toMillis?: () => number } | null | undefined;
  return value?.toMillis?.() ?? 0;
}

/** The unfinished workout, or the latest one if there are somehow several. */
export function useUnfinishedWorkout(uid: string | null): FitnessSessionRow | null {
  const [row, setRow] = useState<FitnessSessionRow | null>(null);
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(sessionsPath(uid), where("status", "==", "in_progress")),
      (snapshot) => {
        const rows = snapshot.docs.map((entry) => ({ id: entry.id, session: entry.data() }));
        rows.sort(
          (a, b) =>
            toMillis(b.session.startedAt) - toMillis(a.session.startedAt) ||
            toMillis(b.session.createdAt) - toMillis(a.session.createdAt) ||
            b.id.localeCompare(a.id),
        );
        setRow(rows[0] ?? null);
      },
      () => setRow(null),
    );
  }, [uid]);
  return row;
}

/** One day from Apple Health. `metrics` is null when that day has nothing. */
export function useHealthMetrics(uid: string | null, date: LocalDate) {
  const [state, setState] = useState<{
    date: LocalDate;
    metrics: FitnessHealthMetricsDoc | null;
    failed: boolean;
  } | null>(null);
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      fitnessHealthMetricPath(uid, date),
      (snapshot) => setState({ date, metrics: snapshot.data() ?? null, failed: false }),
      () => setState({ date, metrics: null, failed: true }),
    );
  }, [uid, date]);
  const current = state?.date === date ? state : null;
  return {
    loaded: current !== null,
    metrics: current?.metrics ?? null,
    failed: current?.failed ?? false,
  };
}

/** Creates an unfinished workout and opens it. It also works offline. */
export function useStartWorkout(uid: string | null) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async (
    date: LocalDate,
    /** Leave out to start without a plan. */
    planned?: { id: string; name: string },
    /** Exercises changed for this workout only. */
    exercises?: PlannedExercise[] | null,
  ) => {
    if (!uid || starting) return;
    setStarting(true);
    setError(null);
    const ref = doc(sessionsPath(uid));
    const session = {
      localDate: date,
      originalLocalDate: date,
      name: planned?.name ?? "Freestyle workout",
      source: "compass",
      activityType: "weight_lifting",
      ...(planned ? { programSessionId: planned.id } : { plannedExercises: [] }),
      ...(planned && exercises ? { plannedExercises: exercises } : {}),
      status: "in_progress",
      sets: [],
      date: serverTimestamp(),
      startedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      const write = setDoc(ref, session as unknown as SessionDoc);
      if (navigator.onLine) {
        await write;
        router.push(`/workout/${ref.id}`);
      } else {
        // Offline the write waits on the device, and only this page is cached.
        write.catch((cause) => console.warn("Offline workout start failed:", cause));
        window.location.assign(`/workout/offline?id=${encodeURIComponent(ref.id)}`);
      }
    } catch {
      setError("Couldn't start that workout. Try again.");
      setStarting(false);
    }
  };

  return { start, starting, error };
}
