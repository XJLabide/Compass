import { expect, test } from "@playwright/test";

import {
  calculateNutritionTargets,
  getNutritionApproaches,
  NUTRITION_ACTIVITY_FACTORS,
  NUTRITION_GOALS,
} from "../../src/lib/nutrition/targets";

test("estimates Mifflin–St Jeor maintenance and editable macro targets", () => {
  const targets = calculateNutritionTargets({
    ageYears: 30,
    sexForEquation: "male",
    heightCm: 180,
    currentWeightKg: 80,
    activityLevel: "active",
    goal: "maintain",
    approach: "maintenance",
  });

  expect(targets).toEqual({
    bmrCaloriesKcal: 1780,
    activityFactor: 1.55,
    maintenanceCaloriesKcal: 2759,
    calorieTargetKcal: 2759,
    proteinTargetG: 128,
    carbTargetG: 389,
    fatTargetG: 77,
    calorieAdjustmentPercent: 0,
  });
});

test("matches the provided Mifflin example for a balanced fat-loss deficit", () => {
  const targets = calculateNutritionTargets({
    ageYears: 23,
    sexForEquation: "male",
    heightCm: 165.1,
    currentWeightKg: 75,
    activityLevel: "low_active",
    goal: "lose_fat",
    approach: "balanced_deficit",
  });

  expect(targets).toEqual({
    bmrCaloriesKcal: 1672,
    activityFactor: 1.375,
    maintenanceCaloriesKcal: 2299,
    calorieTargetKcal: 2069,
    proteinTargetG: 135,
    carbTargetG: 253,
    fatTargetG: 57,
    calorieAdjustmentPercent: -10,
  });
});

test("uses the selected activity factors", () => {
  expect(NUTRITION_ACTIVITY_FACTORS).toEqual({
    sedentary: 1.2,
    low_active: 1.375,
    active: 1.55,
    very_active: 1.725,
    extra_active: 1.9,
  });
});

test("supports a lose-fat-and-build-muscle goal with a modest deficit", () => {
  expect(NUTRITION_GOALS.some((goal) => goal.value === "recomp")).toBe(true);
  expect(getNutritionApproaches("recomp").map((approach) => approach.value)).toEqual([
    "recomp_small_deficit",
    "maintenance",
  ]);

  const targets = calculateNutritionTargets({
    ageYears: 23,
    sexForEquation: "male",
    heightCm: 165.1,
    currentWeightKg: 75,
    activityLevel: "low_active",
    goal: "recomp",
    approach: "recomp_small_deficit",
  });

  expect(targets).toEqual({
    bmrCaloriesKcal: 1672,
    activityFactor: 1.375,
    maintenanceCaloriesKcal: 2299,
    calorieTargetKcal: 2184,
    proteinTargetG: 135,
    carbTargetG: 275,
    fatTargetG: 61,
    calorieAdjustmentPercent: -5,
  });
});

test("rejects measurements outside a plausible adult range", () => {
  expect(() =>
    calculateNutritionTargets({
      ageYears: 23,
      sexForEquation: "male",
      heightCm: 165 * 2.54,
      currentWeightKg: 75,
      activityLevel: "low_active",
      goal: "lose_fat",
      approach: "balanced_deficit",
    }),
  ).toThrow(/90 and 250 centimeters/);
});

test("requires manual targets for users below the automatic-calculation age", () => {
  expect(() =>
    calculateNutritionTargets({
      ageYears: 18,
      sexForEquation: "female",
      heightCm: 165,
      currentWeightKg: 65,
      activityLevel: "low_active",
      goal: "maintain",
      approach: "maintenance",
    }),
  ).toThrow(/19/);
});

test("rejects an approach that does not match the selected goal", () => {
  expect(() =>
    calculateNutritionTargets({
      ageYears: 30,
      sexForEquation: "male",
      heightCm: 180,
      currentWeightKg: 80,
      activityLevel: "active",
      goal: "build_muscle",
      approach: "balanced_deficit",
    }),
  ).toThrow();
});
