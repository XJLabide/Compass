import { seedUserDocument } from "./auth";
import { daysAgo } from "./home";

const planned = (exerciseId: string, name: string, order: number, reps = [8, 12]) => ({
  exerciseId,
  name,
  targetSets: 3,
  repRangeLow: reps[0],
  repRangeHigh: reps[1],
  order,
});

/** Two workouts, each planned every other day of the week. */
export async function seedProgram(
  uid: string,
  extraName = "Split squat",
  programName = "Upper and lower",
): Promise<void> {
  await seedUserDocument(uid, "program/active", {
    name: programName,
    sessions: [
      {
        id: "lower",
        name: "Lower body",
        exercises: [
          planned("back-squat", "Back squat", 0, [5, 5]),
          planned("romanian-deadlift", "Romanian deadlift", 1),
          planned("split-squat", extraName, 2),
          planned("leg-curl", "Leg curl", 3),
        ],
      },
      { id: "upper", name: "Upper body", exercises: [planned("bench-press", "Bench press", 0)] },
    ],
    schedule: {
      "0": "lower",
      "1": "upper",
      "2": "lower",
      "3": "upper",
      "4": "lower",
      "5": "upper",
      "6": "lower",
    },
  });
}

/** Four weeks of workouts, runs and matches, and a day from Apple Health. */
export async function seedActivity(uid: string, name = "Badminton"): Promise<void> {
  const at = (days: number) => new Date(Date.now() - days * 86_400_000);
  const base = (days: number) => ({
    localDate: daysAgo(days),
    date: at(days),
    startedAt: at(days),
    status: "completed",
    source: "compass",
  });
  const seeds: [string, Parameters<typeof seedUserDocument>[2]][] = [];
  for (let week = 0; week < 4; week += 1) {
    const day = week * 7;
    seeds.push(
      [
        `sessions/lift-${week}`,
        {
          ...base(day + 1),
          name: "Upper body",
          activityType: "weight_lifting",
          programSessionId: "upper",
          durationMin: 52,
          sets: [{ exerciseId: "bench-press", weightKg: 80, reps: 8, order: 0 }],
        },
      ],
      [
        `sessions/run-${week}`,
        {
          ...base(day),
          name: "Easy Run",
          activityType: "running",
          distanceKm: 5 + week,
          durationMin: 30,
          paceMinPerKm: 6.25,
          caloriesBurned: 320,
          sets: [],
        },
      ],
      [
        `sessions/game-${week}`,
        {
          ...base(day),
          name,
          sportName: name,
          activityType: "sports",
          gameType: "match",
          matchOutcome: week % 2 === 0 ? "win" : "loss",
          score: "21-18",
          opponent: "Downtown Squad",
          durationMin: 60,
          averageHeartRateBpm: 142,
          maxHeartRateBpm: 171,
          sets: [],
        },
      ],
    );
  }
  seeds.push([
    `fitnessHealthMetrics/${daysAgo(0)}`,
    {
      localDate: daysAgo(0),
      source: "apple_health",
      steps: 6420,
      watchSteps: 5900,
      watchActiveEnergyKcal: 310,
      activeEnergyKcal: 340,
      basalEnergyKcal: 1720,
      caloriesOutKcal: 2060,
      sleepMinutes: 430,
      averageHeartRateBpm: 72,
      restingHeartRateBpm: 55,
    },
  ]);
  await Promise.all(seeds.map(([path, seed]) => seedUserDocument(uid, path, seed)));
}

/**
 * A workout in progress at `/workout/live` with one of three back squats
 * logged, and the same workout finished a week ago at `/workout/past`. `name`
 * is used for the third exercise.
 */
export async function seedWorkout(uid: string, name = "Split squat"): Promise<void> {
  await seedProgram(uid, name);
  const plannedExercises = [
    planned("back-squat", "Back squat", 0, [6, 8]),
    planned("romanian-deadlift", "Romanian deadlift", 1),
    planned("split-squat", name, 2),
  ];
  const session = (days: number) => ({
    localDate: daysAgo(days),
    date: new Date(Date.now() - days * 86_400_000),
    startedAt: new Date(Date.now() - days * 86_400_000 - 1_800_000),
    source: "compass",
    activityType: "weight_lifting",
    name: "Lower body",
    programSessionId: "lower",
    plannedExercises,
  });
  const set = (exerciseId: string, order: number, weightKg: number, reps: number) => ({
    clientId: `${exerciseId}-${order}`,
    exerciseId,
    order,
    weightKg,
    reps,
  });
  await seedUserDocument(uid, "sessions/past", {
    ...session(7),
    status: "completed",
    finishedAt: new Date(Date.now() - 7 * 86_400_000),
    durationMin: 52,
    sets: [
      { ...set("back-squat", 0, 80, 8), isPR: true },
      { ...set("back-squat", 1, 77.5, 8), rpe: 8 },
      set("romanian-deadlift", 2, 70, 10),
      set("split-squat", 3, 16, 10),
    ],
  });
  await seedUserDocument(uid, "sessions/live", {
    ...session(0),
    status: "in_progress",
    sets: [set("back-squat", 0, 82.5, 7)],
  });
}
