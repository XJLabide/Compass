import { serverTimestamp, type WriteBatch } from "firebase/firestore";

import { goalPath } from "@/lib/db/paths";
import type { DailyPriority } from "@/lib/db/types";
import { linkedMilestone, type GoalRow } from "@/lib/today/priorities";

/**
 * Add ticking or reopening the milestones these priorities stand for to a
 * batch. A goal's milestones are stored as one list, so several changes to the
 * same goal go in one update. Goals and milestones that are gone are skipped.
 */
export function stageMilestonesDone(
  batch: WriteBatch,
  uid: string,
  goals: readonly GoalRow[],
  priorities: readonly DailyPriority[],
  done: boolean,
): void {
  for (const goal of goals) {
    const ids = new Set(
      priorities.flatMap((priority) => {
        const milestone = linkedMilestone(goal, priority);
        return milestone && milestone.done !== done ? [milestone.id] : [];
      }),
    );
    if (ids.size === 0) continue;
    batch.update(goalPath(uid, goal.id), {
      milestones: goal.data.milestones.map((milestone) =>
        ids.has(milestone.id) ? { ...milestone, done } : milestone,
      ),
      updatedAt: serverTimestamp(),
    });
  }
}
