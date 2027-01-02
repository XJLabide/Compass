import { hasDailyLog } from "@/lib/day/dailyLog";
import type { DailyDoc, Profile, SessionDoc } from "@/lib/db/types";

/** After a week of use Home has enough of its own to show. */
export const SETTLED_IN_DAYS = 7;

export interface SetupStep {
  id: "priority" | "weight" | "food" | "program" | "budget" | "routine";
  label: string;
  detail: string;
  /** What the button says. */
  action: string;
  href: string;
  isDone: boolean;
}

export function countLoggedDays(daily: readonly DailyDoc[]): number {
  return daily.filter(hasDailyLog).length;
}

/** Whether the account has been used enough to leave the checklist behind. */
export function isSettledIn(
  daily: readonly DailyDoc[],
  sessions: readonly SessionDoc[],
): boolean {
  const workouts = sessions.filter(({ status }) => status !== "discarded").length;
  return countLoggedDays(daily) >= SETTLED_IN_DAYS || workouts >= SETTLED_IN_DAYS;
}

/** Each step is done when what it asks for exists, wherever it was added. */
export function buildSetupSteps({
  daily,
  profile,
  hasProgram,
  hasBudget,
  hasRoutine,
}: {
  daily: readonly DailyDoc[];
  profile: Pick<Profile, "calorieTargetKcal" | "proteinTargetG" | "budgets">;
  hasProgram: boolean;
  /** A saved budget. Limits per category are on the profile. */
  hasBudget: boolean;
  hasRoutine: boolean;
}): SetupStep[] {
  return [
    {
      id: "priority",
      label: "Choose what matters most today",
      detail: "Up to three things",
      action: "Choose",
      href: "/today",
      isDone: daily.some(({ priorities }) => (priorities?.length ?? 0) > 0),
    },
    {
      id: "weight",
      label: "Log today's weight",
      detail: "Starts your bodyweight trend",
      action: "Log",
      href: "/check-in",
      isDone: daily.some(({ bodyweightKg }) => bodyweightKg !== undefined),
    },
    {
      id: "food",
      label: "Set food targets",
      detail: "Calories and protein",
      action: "Set",
      href: "/settings#targets",
      isDone: Boolean(profile.calorieTargetKcal || profile.proteinTargetG),
    },
    {
      id: "program",
      label: "Pick a training program",
      detail: "Or start a workout without one",
      action: "Pick",
      href: "/fitness",
      isDone: hasProgram,
    },
    {
      id: "budget",
      label: "Set a budget",
      detail: "Shows what you have left",
      action: "Set",
      href: "/money?tab=budget",
      isDone: hasBudget || Object.keys(profile.budgets ?? {}).length > 0,
    },
    {
      id: "routine",
      label: "Add your first routine",
      detail: "Something you do most days",
      action: "Add",
      href: "/todos?tab=routines",
      isDone: hasRoutine,
    },
  ];
}
