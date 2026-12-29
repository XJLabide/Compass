import { seedUserDocument } from "./auth";

export const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

/**
 * Eight weeks of use: a daily log every day except twelve days ago, a workout
 * a week, and something in every other part of Compass.
 */
export async function seedBusyHome(uid: string): Promise<void> {
  const seeds: [string, Parameters<typeof seedUserDocument>[2]][] = [];
  for (let days = 0; days < 56; days += 1) {
    if (days === 12) continue;
    seeds.push([
      `daily/${daysAgo(days)}`,
      {
        localDate: daysAgo(days),
        bodyweightKg: 72 + days * 0.02,
        proteinG: days % 2 === 0 ? 180 : 140,
        sleepHours: 7.5,
      },
    ]);
  }
  for (let days = 1; days < 56; days += 7) {
    seeds.push([
      `sessions/workout-${days}`,
      {
        localDate: daysAgo(days),
        status: "completed",
        sets: [
          { exerciseId: "bench-press", weightKg: 100, reps: 10, order: 0 },
          { exerciseId: "pull-up", weightKg: 50, reps: 10, order: 1 },
        ],
      },
    ]);
  }
  ["Bench press", "Pull up", "Deadlift", "Back squat"].forEach((exerciseName, index) =>
    seeds.push([
      `prs/pr-${index}`,
      {
        exerciseId: "bench-press",
        exerciseName,
        weightKg: 100,
        reps: 5,
        e1RMKg: 116.7,
        sessionId: `workout-${index}`,
        localDate: daysAgo(index),
        date: new Date(Date.now() - index * 86_400_000),
      },
    ]),
  );
  seeds.push(
    ["projects/site", { name: "Portfolio site", columns: [], archived: false }],
    ["todos/site-1", { title: "Write copy", done: true, projectId: "site" }],
    ["todos/site-2", { title: "Pick photos", done: false, projectId: "site" }],
    [
      "expenses/pay",
      { kind: "income", amountMinor: 4_800_000, currency: "USD", category: "salary", localDate: daysAgo(0) },
    ],
    [
      "expenses/food",
      { kind: "expense", amountMinor: 2_135_000, currency: "USD", category: "food", localDate: daysAgo(0) },
    ],
  );
  await Promise.all(seeds.map(([path, seed]) => seedUserDocument(uid, path, seed)));
}
