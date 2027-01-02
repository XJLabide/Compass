"use client";

import { useEffect, useState } from "react";
import {
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type Query,
} from "firebase/firestore";

import { HOME_WINDOW_DAYS } from "@/lib/dashboard/home";
import {
  budgetsPath,
  dailyCollectionPath,
  expensesPath,
  projectsPath,
  prsPath,
  routinesPath,
  sessionsPath,
  todosPath,
} from "@/lib/db/paths";
import type {
  BudgetDoc,
  DailyDoc,
  ExpenseDoc,
  LocalDate,
  PRDoc,
  RoutineDoc,
  SessionDoc,
} from "@/lib/db/types";
import { addDaysIso } from "@/lib/routines/helpers";
import type { ProjectRow, TodoRow } from "@/lib/todos/completion";

const RECENT_PR_COUNT = 4;

/** Everything Home shows, loaded once and shared by its cards. */
export interface HomeData {
  /** Null while loading. */
  daily: DailyDoc[] | null;
  sessions: SessionDoc[] | null;
  todos: TodoRow[] | null;
  projects: ProjectRow[] | null;
  routines: { id: string; data: RoutineDoc }[] | null;
  expenses: ExpenseDoc[] | null;
  prs: PRDoc[] | null;
  /** One at most: only whether there is a budget matters here. */
  budgets: BudgetDoc[] | null;
}

const LOADING: HomeData = {
  daily: null,
  sessions: null,
  todos: null,
  projects: null,
  routines: null,
  expenses: null,
  prs: null,
  budgets: null,
};

export default function useHomeData({
  uid,
  today,
  activeDate,
}: {
  uid: string;
  /** The calendar date. */
  today: LocalDate;
  /** The day in progress, which can still be yesterday after midnight. */
  activeDate: LocalDate;
}): HomeData & { failed: ReadonlySet<keyof HomeData> } {
  const [data, setData] = useState(LOADING);
  const [failed, setFailed] = useState<ReadonlySet<keyof HomeData>>(new Set());

  useEffect(() => {
    const windowStart = addDaysIso(today, -(HOME_WINDOW_DAYS - 1));
    const listen = <T, K extends keyof HomeData>(
      key: K,
      source: Query<T>,
      toRow: (id: string, doc: T) => NonNullable<HomeData[K]>[number],
    ) =>
      onSnapshot(
        source,
        (snap) => {
          const rows = snap.docs.map((doc) => toRow(doc.id, doc.data()));
          setData((current) => ({ ...current, [key]: rows }));
          setFailed((current) => {
            if (!current.has(key)) return current;
            const next = new Set(current);
            next.delete(key);
            return next;
          });
        },
        () => setFailed((current) => new Set(current).add(key)),
      );

    const stops = [
      listen(
        "daily",
        query(
          dailyCollectionPath(uid),
          where("localDate", ">=", windowStart),
          where("localDate", "<=", today),
          orderBy("localDate", "asc"),
        ),
        (_, doc) => doc,
      ),
      listen(
        "sessions",
        query(
          sessionsPath(uid),
          where("localDate", ">=", windowStart),
          where("localDate", "<=", today),
          orderBy("localDate", "asc"),
        ),
        (_, doc) => doc,
      ),
      // All todos, so completing a repeating one can see an existing next
      // occurrence, and projects can count their cards.
      listen("todos", query(todosPath(uid), orderBy("createdAt", "desc")), (id, doc) => ({
        id,
        data: doc,
      })),
      listen("projects", query(projectsPath(uid)), (id, doc) => ({ id, data: doc })),
      listen("routines", query(routinesPath(uid), orderBy("createdAt", "desc")), (id, doc) => ({
        id,
        data: doc,
      })),
      listen(
        "prs",
        query(prsPath(uid), orderBy("date", "desc"), limit(RECENT_PR_COUNT)),
        (_, doc) => doc,
      ),
      listen("budgets", query(budgetsPath(uid), limit(1)), (_, doc) => doc),
      listen(
        "expenses",
        query(
          expensesPath(uid),
          where("localDate", ">=", `${activeDate.slice(0, 7)}-01`),
          orderBy("localDate", "asc"),
        ),
        (_, doc) => doc,
      ),
    ];
    return () => stops.forEach((stop) => stop());
  }, [uid, today, activeDate]);

  return { ...data, failed };
}
