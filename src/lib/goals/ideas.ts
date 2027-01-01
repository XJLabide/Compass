import type { GoalLifeArea, GoalMetricSource } from "@/lib/db/types";

export interface GoalIdea {
  title: string;
  /** The number to follow. Without a target, the form asks for it. */
  metric?: { source: GoalMetricSource; target?: number };
}

/** The user's own daily targets, where they have set them. */
export interface DailyTargets {
  calories?: number;
  protein?: number;
}

/** Goals to start from in each area. Nothing here is stored until a goal is created. */
export function goalIdeas(area: GoalLifeArea, targets: DailyTargets): readonly GoalIdea[] {
  return {
    fitness: [
      { title: "Train three times a week", metric: { source: "workouts_per_week", target: 3 } },
      { title: "Reach a target weight", metric: { source: "bodyweight" } },
      { title: "Walk 8,000 steps a day", metric: { source: "steps_avg", target: 8000 } },
    ],
    nutrition: [
      { title: "Eat enough protein", metric: { source: "protein_avg", target: targets.protein } },
      {
        title: "Stay within my calorie target",
        metric: { source: "calories_avg", target: targets.calories },
      },
      { title: "Cook at home more" },
    ],
    habits: [
      { title: "Sleep seven hours", metric: { source: "sleep_avg", target: 7 } },
      { title: "Read every day" },
      { title: "No phone before bed" },
    ],
    money: [
      { title: "Save one month of costs" },
      { title: "Pay off a card" },
      { title: "Spend less on eating out" },
    ],
    personal: [
      { title: "Finish a course" },
      { title: "Launch a side project" },
      { title: "Call family weekly" },
    ],
  }[area] as readonly GoalIdea[];
}
