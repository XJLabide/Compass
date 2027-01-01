import type {
  GoalDoc,
  GoalLifeArea,
  GoalMetric,
  GoalMetricDirection,
  GoalMetricSource,
  GoalMilestone,
  GoalState,
  GoalStatus,
} from "@/lib/db/types";
import type { MetricSnapshot } from "@/lib/goals/useMetricSnapshot";

/** The longest goal or milestone title that can be saved. */
export const GOAL_TITLE_MAX_LENGTH = 200;

export const LIFE_AREAS: readonly {
  id: GoalLifeArea;
  name: string;
  description: string;
  href: string;
}[] = [
  {
    id: "fitness",
    name: "Fitness",
    description: "Training, weight, steps, running and sports",
    href: "/fitness",
  },
  {
    id: "nutrition",
    name: "Nutrition",
    description: "Calories, protein and meals",
    href: "/nutrition",
  },
  {
    // Stored as "habits" since before the app called them routines.
    id: "habits",
    name: "Routines",
    description: "Routines, streaks and sleep",
    href: "/todos?tab=routines",
  },
  {
    id: "money",
    name: "Finances",
    description: "Budgets, fees, spending and savings",
    href: "/money",
  },
  {
    id: "personal",
    name: "Personal",
    description: "Work, learning, projects and admin",
    href: "/todos",
  },
];

export function areaName(area: GoalLifeArea): string {
  return LIFE_AREAS.find(({ id }) => id === area)?.name ?? "Personal";
}

export const STATUS_LABELS: Record<GoalStatus, string> = {
  on_track: "On track",
  ahead: "Ahead",
  behind: "Behind",
  off_track: "Off track",
  needs_data: "Needs data",
  blocked: "Blocked",
  done: "Done",
};

export const STATE_LABELS: Record<GoalState, string> = {
  active: "Active",
  later: "Later",
  completed: "Finished",
};

export const SOURCE_OPTIONS: {
  value: GoalMetricSource;
  label: string;
  unit: string;
  direction: GoalMetricDirection;
}[] = [
  { value: "manual", label: "Manual progress", unit: "", direction: "reach" },
  { value: "bodyweight", label: "Bodyweight", unit: "kg", direction: "reach" },
  {
    value: "workouts_per_week",
    label: "Workouts per week",
    unit: "/ week",
    direction: "at_least",
  },
  {
    value: "calories_avg",
    label: "Average calories",
    unit: "kcal",
    direction: "at_most",
  },
  {
    value: "protein_avg",
    label: "Average protein",
    unit: "g",
    direction: "at_least",
  },
  { value: "steps_avg", label: "Average steps", unit: "steps", direction: "at_least" },
  { value: "sleep_avg", label: "Average sleep", unit: "h", direction: "at_least" },
  {
    value: "routine_completion",
    label: "Routine completion",
    unit: "%",
    direction: "at_least",
  },
  { value: "budget_spend", label: "Budget spend", unit: "", direction: "at_most" },
];

export function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/** The most milestones a goal can store. */
export const MAX_MILESTONES = 50;

export function toggleMilestone(milestones: readonly GoalMilestone[], id: string): GoalMilestone[] {
  return milestones.map((milestone) =>
    milestone.id === id ? { ...milestone, done: !milestone.done } : milestone,
  );
}

/**
 * Add a milestone, or replace the one with its id. The next step is the first
 * open one, so a new date puts it before the first open one that is due later.
 */
export function placeMilestone(
  milestones: readonly GoalMilestone[],
  next: GoalMilestone,
): GoalMilestone[] {
  const { dueDate } = next;
  const current = milestones.find(({ id }) => id === next.id);
  if (current && (!dueDate || current.dueDate === dueDate)) {
    return milestones.map((milestone) => (milestone.id === next.id ? next : milestone));
  }
  const others = milestones.filter(({ id }) => id !== next.id);
  const later = dueDate
    ? others.findIndex((other) => !other.done && other.dueDate && other.dueDate > dueDate)
    : -1;
  const index = later === -1 ? others.length : later;
  return [...others.slice(0, index), next, ...others.slice(index)];
}

/** A target as typed. Blank means there is none, not zero. */
export function parseTarget(value: string): number | null {
  if (value.trim() === "") return null;
  const next = Number(value);
  return Number.isFinite(next) ? next : null;
}

export function metricFromForm(source: GoalMetricSource, target: number): GoalMetric {
  const option = SOURCE_OPTIONS.find((item) => item.value === source) ?? SOURCE_OPTIONS[0]!;
  return {
    id: makeId(),
    label: option.label,
    source: option.value,
    direction: option.direction,
    target,
    unit: option.unit,
  };
}

/** A target left blank used to be saved as 0, so 0 means there is no target. */
const hasTarget = (metric: GoalMetric) => metric.target !== 0;

/** The goal's targets, main one first. */
export function goalMetrics(goal: GoalDoc): GoalMetric[] {
  return [
    ...(goal.primaryMetric ? [goal.primaryMetric] : []),
    ...(goal.supportingMetrics ?? []),
  ].filter(hasTarget);
}

/** What each number counts, after the number itself. */
const PHRASES: Partial<Record<GoalMetricSource, string>> = {
  bodyweight: "kg this week",
  workouts_per_week: "workouts this week",
  calories_avg: "kcal a day this week",
  protein_avg: "g of protein a day this week",
  steps_avg: "steps a day this week",
  sleep_avg: "hours of sleep a night this week",
  routine_completion: "of routines done this week",
};

function formatNumber(value: number, source: GoalMetricSource): string {
  const rounded = Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded.toLocaleString("en-US")}${source === "routine_completion" ? "%" : ""}`;
}

/** "at least 4 / week", "at most 2,100 kcal" or "70 kg" */
export function targetLabel({ direction, target, source, unit }: GoalMetric): string {
  const prefix =
    direction === "at_most" ? "at most " : direction === "at_least" ? "at least " : "";
  const suffix = unit && unit !== "%" ? ` ${unit === "/ week" ? "a week" : unit}` : "";
  return `${prefix}${formatNumber(target, source)}${suffix}`;
}

export function metricOnTrack(metric: GoalMetric, current: number): boolean {
  if (metric.direction === "at_most") return current <= metric.target;
  if (metric.direction === "at_least") return current >= metric.target;
  return Math.abs(current - metric.target) < 0.0001;
}

export interface GoalProgress {
  /** The number that leads, such as "6". */
  value: string;
  /** What follows it, such as "of 10 milestones". */
  rest: string;
  /** From 0 to 1, or null when a bar would not mean anything. */
  share: number | null;
}

export function metricProgress(
  metric: GoalMetric,
  snapshot: MetricSnapshot,
): GoalProgress | null {
  const current = snapshot[metric.source];
  const phrase = PHRASES[metric.source];
  if (current === undefined || current === null || !phrase) return null;
  const value = formatNumber(current, metric.source);
  if (metric.direction === "at_least" && metric.source !== "routine_completion") {
    return {
      value,
      rest: `of ${formatNumber(metric.target, metric.source)} ${phrase}`,
      share: Math.min(1, current / metric.target),
    };
  }
  return {
    value,
    rest: `${phrase}, target ${targetLabel(metric)}`,
    share: metric.direction === "at_least" ? Math.min(1, current / metric.target) : null,
  };
}

/** The main tracked number when there is one, otherwise the milestones done. */
export function goalProgress(goal: GoalDoc, snapshot: MetricSnapshot): GoalProgress | null {
  const tracked =
    goal.primaryMetric && hasTarget(goal.primaryMetric)
      ? metricProgress(goal.primaryMetric, snapshot)
      : null;
  if (tracked) return tracked;
  const milestones = goal.milestones ?? [];
  if (milestones.length === 0) return null;
  const done = milestones.filter((milestone) => milestone.done).length;
  return {
    value: String(done),
    rest: `of ${milestones.length} ${milestones.length === 1 ? "milestone" : "milestones"}`,
    share: done / milestones.length,
  };
}
