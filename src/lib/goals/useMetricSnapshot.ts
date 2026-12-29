"use client";

import { useEffect, useMemo, useState } from "react";
import { onSnapshot, orderBy, query, where } from "firebase/firestore";

import { countWorkoutsDone, getWeekWindow, isWithinWeek } from "@/lib/dashboard/weekly";
import { dailyCollectionPath, routinesPath, sessionsPath } from "@/lib/db/paths";
import type { DailyDoc, GoalMetricSource, RoutineDoc, SessionDoc } from "@/lib/db/types";

export type MetricSnapshot = Partial<Record<GoalMetricSource, number | null>>;

function avgDailyMetric(
  daily: readonly DailyDoc[],
  field: "bodyweightKg" | "calories" | "proteinG" | "steps" | "sleepHours",
  start: string,
  end: string,
): number | null {
  let sum = 0;
  let n = 0;
  for (const doc of daily) {
    if (!isWithinWeek(doc.localDate, start, end)) continue;
    const value = doc[field];
    if (typeof value === "number" && Number.isFinite(value)) {
      sum += value;
      n += 1;
    }
  }
  return n === 0 ? null : sum / n;
}

function routineCompletion(
  routines: readonly RoutineDoc[],
  start: string,
  end: string,
): number | null {
  let scheduled = 0;
  let done = 0;
  const startDate = Date.parse(`${start}T00:00:00Z`);
  const endDate = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(startDate) || Number.isNaN(endDate)) return null;

  for (let time = startDate; time <= endDate; time += 24 * 60 * 60 * 1000) {
    const date = new Date(time);
    const localDate = date.toISOString().slice(0, 10);
    const dow = date.getUTCDay();
    for (const routine of routines) {
      if (!routine.active) continue;
      if (!routine.weekdays.includes(dow)) continue;
      scheduled += 1;
      if (routine.done?.[localDate]) done += 1;
    }
  }

  return scheduled === 0 ? null : (done / scheduled) * 100;
}

/** This week's tracked numbers, which goals are measured against. */
export function useMetricSnapshot(uid: string | null, timezone: string): MetricSnapshot {
  const [daily, setDaily] = useState<DailyDoc[] | null>(null);
  const [sessions, setSessions] = useState<SessionDoc[] | null>(null);
  const [routines, setRoutines] = useState<RoutineDoc[] | null>(null);

  const window = useMemo(
    () => getWeekWindow(new Date(), timezone || "UTC"),
    [timezone],
  );

  useEffect(() => {
    if (!uid) return;
    const q = query(
      dailyCollectionPath(uid),
      where("localDate", ">=", window.startLocalDate),
      where("localDate", "<=", window.endLocalDate),
      orderBy("localDate", "asc"),
    );
    const unsub = onSnapshot(q, (snap) =>
      setDaily(snap.docs.map((doc) => doc.data())),
    );
    return () => unsub();
  }, [uid, window.startLocalDate, window.endLocalDate]);

  useEffect(() => {
    if (!uid) return;
    const q = query(
      sessionsPath(uid),
      where("localDate", ">=", window.startLocalDate),
      where("localDate", "<=", window.endLocalDate),
      orderBy("localDate", "asc"),
    );
    const unsub = onSnapshot(q, (snap) =>
      setSessions(snap.docs.map((doc) => doc.data())),
    );
    return () => unsub();
  }, [uid, window.startLocalDate, window.endLocalDate]);

  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(routinesPath(uid), (snap) =>
      setRoutines(snap.docs.map((doc) => doc.data())),
    );
    return () => unsub();
  }, [uid]);

  return useMemo(() => {
    const snapshot: MetricSnapshot = {};
    if (daily) {
      snapshot.bodyweight = avgDailyMetric(
        daily,
        "bodyweightKg",
        window.startLocalDate,
        window.endLocalDate,
      );
      snapshot.calories_avg = avgDailyMetric(
        daily,
        "calories",
        window.startLocalDate,
        window.endLocalDate,
      );
      snapshot.protein_avg = avgDailyMetric(
        daily,
        "proteinG",
        window.startLocalDate,
        window.endLocalDate,
      );
      snapshot.steps_avg = avgDailyMetric(
        daily,
        "steps",
        window.startLocalDate,
        window.endLocalDate,
      );
      snapshot.sleep_avg = avgDailyMetric(
        daily,
        "sleepHours",
        window.startLocalDate,
        window.endLocalDate,
      );
    }
    if (sessions) {
      snapshot.workouts_per_week = countWorkoutsDone(
        sessions,
        window.startLocalDate,
        window.endLocalDate,
      );
    }
    if (routines) {
      snapshot.routine_completion = routineCompletion(
        routines,
        window.startLocalDate,
        window.endLocalDate,
      );
    }
    return snapshot;
  }, [daily, sessions, routines, window.startLocalDate, window.endLocalDate]);
}
