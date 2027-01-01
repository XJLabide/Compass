import { seedUserDocument } from "./auth";
import { daysAgo } from "./home";

/**
 * Two active goals in Personal, one measured in Fitness with a workout logged
 * today, one for later and one finished. `name` is used for the most urgent
 * goal and its next milestone.
 */
export async function seedGoals(uid: string, name = "Finish the course"): Promise<void> {
  const goal = (id: string, priorityRank: number, fields: Record<string, unknown>) =>
    seedUserDocument(uid, `goals/${id}`, {
      state: "active",
      status: "needs_data",
      priorityRank,
      supportingMetrics: [],
      milestones: [],
      ...fields,
    } as never);
  await Promise.all([
    goal("train", 0, {
      title: "Train four times a week",
      area: "fitness",
      primaryMetric: {
        id: "workouts",
        label: "Workouts per week",
        source: "workouts_per_week",
        direction: "at_least",
        target: 4,
        unit: "/ week",
      },
    }),
    goal("course", 1, {
      title: name,
      area: "personal",
      deadlineLocalDate: daysAgo(-20),
      milestones: [
        { id: "m1", title: "Finish module 1", done: true },
        { id: "m2", title: `${name}: module 2`, done: false, dueDate: daysAgo(-5) },
        { id: "m3", title: "Take the exam", done: false },
      ],
    }),
    goal("side", 2, { title: "Launch a side project", area: "personal", status: "on_track" }),
    goal("read", 3, { title: "Read six books", area: "personal", state: "later" }),
    goal("phone", 4, {
      title: "Pay off the phone",
      area: "money",
      state: "completed",
      status: "done",
    }),
    seedUserDocument(uid, `daily/${daysAgo(0)}`, { localDate: daysAgo(0), bodyweightKg: 72.4 }),
  ]);
}
