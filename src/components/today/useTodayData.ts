"use client";

import { useEffect, useState } from "react";
import {
  onSnapshot,
  orderBy,
  query,
  where,
  type DocumentReference,
  type Query,
} from "firebase/firestore";

import {
  calendarItemsPath,
  dailyCollectionPath,
  dailyPath,
  expensesPath,
  goalsPath,
  projectsPath,
  routinesPath,
  sessionsPath,
  todosPath,
} from "@/lib/db/paths";
import type { DailyDoc, LocalDate } from "@/lib/db/types";
import { addDaysIso } from "@/lib/routines/helpers";

export type Row<T> = { id: string; data: T };

interface Loaded<T> {
  key: string;
  value: T;
}

/**
 * Subscribe to a query. Null until the first result for this `key`, so a
 * previous day's rows are never shown under a new date. After an error it is
 * empty, or stays null when `required`: guessing "none" there would let a write
 * run on incomplete data.
 */
function useRows<T>(
  key: string | null,
  buildQuery: () => Query<T>,
  onError: () => void,
  { required = false }: { required?: boolean } = {},
): Row<T>[] | null {
  const [state, setState] = useState<Loaded<Row<T>[]> | null>(null);

  useEffect(() => {
    if (!key) return;
    return onSnapshot(
      buildQuery(),
      (snapshot) =>
        setState({
          key,
          value: snapshot.docs.map((item) => ({
            id: item.id,
            // Times this device just wrote read as "now" until the server confirms.
            data: item.data({ serverTimestamps: "estimate" }),
          })),
        }),
      () => {
        onError();
        setState(required ? null : { key, value: [] });
      },
    );
    // `key` identifies the query, so it is the only input that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state !== null && state.key === key ? state.value : null;
}

/** How long to wait for the server before planning without it. */
const CONFIRM_TIMEOUT_MS = 3000;

export interface DayDoc {
  /**
   * - `loading`: nothing certain yet.
   * - `confirmed`: this is the saved day, or the server says there is none.
   * - `unconfirmed`: no answer from the server, and this device has no copy it
   *   can trust: none, or the browser is offline.
   */
  status: "loading" | "confirmed" | "unconfirmed";
  data: DailyDoc | null;
}

const LOADING_DAY: DayDoc = { status: "loading", data: null };

/** Subscribe to one day, telling "no plan" apart from "not known on this device". */
export function useDay(
  key: string | null,
  buildRef: () => DocumentReference<DailyDoc>,
  onError: () => void,
): DayDoc {
  const [state, setState] = useState<Loaded<DayDoc> | null>(null);

  useEffect(() => {
    if (!key) return;
    let latest: DailyDoc | null = null;
    let hasServerAnswer = false;
    let hasCachedPlan = false;
    let hasFailed = false;
    let hasWaited = false;
    const publish = () => {
      if (hasFailed) return;
      // Offline, a cached copy may be behind what another device saved.
      const isConfirmed = hasServerAnswer || (hasCachedPlan && navigator.onLine);
      const status = isConfirmed ? "confirmed" : hasWaited ? "unconfirmed" : "loading";
      setState({ key, value: { status, data: latest } });
    };
    const stopWaiting = () => {
      hasWaited = true;
      publish();
    };

    const unsubscribe = onSnapshot(
      buildRef(),
      { includeMetadataChanges: true },
      (snapshot) => {
        const { fromCache, hasPendingWrites } = snapshot.metadata;
        latest = snapshot.data({ serverTimestamps: "estimate" }) ?? null;
        hasServerAnswer = hasServerAnswer || !fromCache;
        // A cached doc counts as the saved day unless it may exist only because
        // of something logged here while offline.
        hasCachedPlan =
          hasCachedPlan ||
          latest?.priorities !== undefined ||
          (latest !== null && !hasPendingWrites);
        publish();
      },
      // Stay unloaded: writing over an unread day could erase its priorities.
      () => {
        hasFailed = true;
        setState(null);
        onError();
      },
    );
    const timer = window.setTimeout(
      stopWaiting,
      navigator.onLine ? CONFIRM_TIMEOUT_MS : 0,
    );
    window.addEventListener("offline", stopWaiting);
    window.addEventListener("online", publish);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
      window.removeEventListener("offline", stopWaiting);
      window.removeEventListener("online", publish);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state !== null && state.key === key ? state.value : LOADING_DAY;
}

/** Everything the Today page reads, for the day on screen. */
export function useTodayData(
  uid: string | null,
  date: LocalDate,
  nextDate: LocalDate,
) {
  const [loadFailed, setLoadFailed] = useState(false);
  const fail = () => setLoadFailed(true);
  const user = uid ?? "";
  const keyFor = (name: string) => (uid ? `${uid}/${name}` : null);

  return {
    loadFailed,
    todos: useRows(
      keyFor("todos"),
      () => query(todosPath(user), orderBy("createdAt", "desc")),
      fail,
      { required: true },
    ),
    projects: useRows(keyFor("projects"), () => projectsPath(user), fail, {
      required: true,
    }),
    goals: useRows(
      keyFor("goals"),
      () => query(goalsPath(user), orderBy("priorityRank", "asc")),
      fail,
    ),
    routines: useRows(keyFor("routines"), () => routinesPath(user), fail),
    calendarItems: useRows(
      keyFor("calendarItems"),
      () => calendarItemsPath(user),
      fail,
    ),
    /** The day's workouts, so a planned one that is finished says so. */
    sessions: useRows(
      keyFor(`sessions/${date}`),
      () => query(sessionsPath(user), where("localDate", "==", date)),
      fail,
    ),
    expenses: useRows(
      keyFor(`expenses/${date}`),
      () => query(expensesPath(user), where("localDate", "==", date)),
      fail,
    ),
    earlierDays: useRows(
      keyFor(`daily/before/${date}`),
      () =>
        query(
          dailyCollectionPath(user),
          where("localDate", ">=", addDaysIso(date, -7)),
          where("localDate", "<", date),
        ),
      fail,
    ),
    day: useDay(keyFor(`daily/${date}`), () => dailyPath(user, date), fail),
    nextDay: useDay(
      keyFor(`daily/${nextDate}`),
      () => dailyPath(user, nextDate),
      fail,
    ),
  };
}
