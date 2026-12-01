import { expect, test } from "@playwright/test";

import { calculateNutritionTargets } from "../../src/lib/nutrition/targets";

test("estimates adult EER and editable macro targets from profile inputs", () => {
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
    maintenanceCaloriesKcal: 3130,
    calorieTargetKcal: 3130,
    proteinTargetG: 128,
    carbTargetG: 459,
    fatTargetG: 87,
    calorieAdjustmentPercent: 0,
  });
});

test("applies the selected balanced-deficit approach", () => {
  const targets = calculateNutritionTargets({
    ageYears: 30,
    sexForEquation: "female",
    heightCm: 165,
    currentWeightKg: 65,
    activityLevel: "low_active",
    goal: "lose_fat",
    approach: "balanced_deficit",
  });

  expect(targets).toEqual({
    maintenanceCaloriesKcal: 2240,
    calorieTargetKcal: 2020,
    proteinTargetG: 117,
    carbTargetG: 262,
    fatTargetG: 56,
    calorieAdjustmentPercent: -10,
  });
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
