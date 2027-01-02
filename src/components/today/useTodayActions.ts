"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  FieldPath,
  deleteField,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type WriteBatch,
} from "firebase/firestore";

import { dailyPath, routinePath, todoPath } from "@/lib/db/paths";
import type {
  DailyPriority,
  LocalDate,
  PriorityOutcome,
  RoutineDoc,
} from "@/lib/db/types";
import { getFirebaseDb } from "@/lib/firebase";
import { stageMilestonesDone } from "@/lib/goals/stageMilestones";
import {
  planCarryOver,
  stagePriorities,
  withPriorityField,
  type GoalRow,
} from "@/lib/today/priorities";
import {
  setTodoDone,
  stageTodoDone,
  type ProjectRow,
  type TodoRow,
} from "@/lib/todos/completion";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";
import type { DayReview } from "./DayReviewDialog";

function stageDueDate(
  batch: WriteBatch,
  uid: string,
  rows: readonly TodoRow[],
  dueDate: LocalDate,
): void {
  for (const { id } of rows) {
    batch.update(todoPath(uid, id), { dueDate, updatedAt: serverTimestamp() });
  }
}

/** Every write the Today page makes for the day on screen, each guarded against repeats. */
export function useTodayActions({
  uid,
  date,
  priorities,
  todos,
  projects,
  goals,
}: {
  uid: string;
  date: LocalDate;
  priorities: DailyPriority[];
  todos: readonly TodoRow[];
  projects: readonly ProjectRow[];
  goals: readonly GoalRow[];
}) {
  const priorityAction = useGuardedAction("Couldn't save your priorities. Try again.");
  const todoAction = useGuardedAction("Couldn't update your todos. Try again.");
  const routineAction = useGuardedAction("Couldn't update that routine. Try again.");

  // The list is stored whole, so a second quick change must build on the first
  // one even before it comes back from Firestore.
  const latestPriorities = useRef(priorities);
  useEffect(() => {
    latestPriorities.current = priorities;
  }, [priorities]);

  const completion = { uid, today: date, todos, projects };

  const commitPriorities = (
    next: DailyPriority[],
    stageMore?: (batch: WriteBatch) => void,
  ) => {
    const batch = writeBatch(getFirebaseDb());
    stagePriorities(batch, uid, date, next);
    stageMore?.(batch);
    latestPriorities.current = next;
    return batch.commit();
  };

  const withOutcome = (id: string, outcome: PriorityOutcome | undefined) =>
    latestPriorities.current.map((priority) =>
      priority.id === id ? withPriorityField(priority, "outcome", outcome) : priority,
    );

  const stageClose = useCallback(
    (
      batch: WriteBatch,
      review: DayReview,
      nextDate: LocalDate,
      nextDayPriorities: readonly DailyPriority[],
    ) => {
      if (review.priorities.length > 0) {
        stagePriorities(batch, uid, date, review.priorities);
      }
      const note = review.note?.trim();
      batch.set(
        dailyPath(uid, date),
        {
          localDate: date,
          reviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          ...(note === undefined ? {} : { note: note || deleteField() }),
        },
        { merge: true },
      );
      for (const { todoId, outcome } of review.priorities) {
        const todo = todos.find(({ id }) => id === todoId);
        if (todo && outcome === "done") {
          stageTodoDone(batch, { uid, today: date, todos, projects }, todo, true);
        }
      }
      stageMilestonesDone(
        batch,
        uid,
        goals,
        review.priorities.filter(({ outcome }) => outcome === "done"),
        true,
      );
      const plan = planCarryOver({
        nextDayPriorities,
        reviewed: review.priorities,
        carriedIds: review.carriedIds,
        fromDate: date,
      });
      if (plan.changed) stagePriorities(batch, uid, nextDate, plan.priorities);
      stageDueDate(batch, uid, review.todosToMove, nextDate);
    },
    [uid, date, todos, projects, goals],
  );

  return {
    priorityAction,
    todoAction,
    routineAction,
    stageClose,

    /** Check or uncheck a priority, keeping its linked todo or milestone in step. */
    togglePriority: (priority: DailyPriority) => {
      const { id, todoId, outcome } = priority;
      const done = outcome !== "done";
      void priorityAction.run(id, () =>
        commitPriorities(withOutcome(id, done ? "done" : undefined), (batch) => {
          const todo = todos.find((row) => row.id === todoId);
          if (todo) stageTodoDone(batch, completion, todo, done);
          stageMilestonesDone(batch, uid, goals, [priority], done);
        }),
      );
    },
    /** Correct how a priority went on a past day. Todos and milestones are left as they are. */
    setOutcome: ({ id }: DailyPriority, outcome: PriorityOutcome) =>
      void priorityAction.run(id, () => commitPriorities(withOutcome(id, outcome))),
    /** `update` gets the newest list, so nothing saved meanwhile is lost. */
    savePriorities: (update: (current: DailyPriority[]) => DailyPriority[]) =>
      priorityAction.run("list", () =>
        commitPriorities(update(latestPriorities.current)),
      ),

    toggleTodo: (row: TodoRow) =>
      void todoAction.run(row.id, () => setTodoDone(completion, row, !row.data.done)),
    moveTodos: (rows: readonly TodoRow[], dueDate: LocalDate) =>
      todoAction.run("move", () => {
        const batch = writeBatch(getFirebaseDb());
        stageDueDate(batch, uid, rows, dueDate);
        return batch.commit();
      }),

    toggleRoutine: ({ id, data }: { id: string; data: RoutineDoc }) =>
      void routineAction.run(id, () =>
        // One day's entry only, so other days checked elsewhere are untouched.
        updateDoc(
          routinePath(uid, id),
          new FieldPath("done", date),
          data.done?.[date] ? deleteField() : true,
          "updatedAt",
          serverTimestamp(),
        ),
      ),
  };
}
