export type NutritionSexForEquation = "female" | "male";

export type NutritionActivityLevel =
  | "sedentary"
  | "low_active"
  | "active"
  | "very_active";

export type NutritionGoal =
  | "lose_fat"
  | "maintain"
  | "build_muscle"
  | "strength";

export type NutritionApproach =
  | "balanced_deficit"
  | "aggressive_deficit"
  | "maintenance"
  | "steady_gain"
  | "aggressive_gain";

export type NutritionTargetMethod = "manual" | "nasem_eer_2023";

export interface NutritionMacroTargets {
  calorieTargetKcal: number;
  proteinTargetG: number;
  carbTargetG: number;
  fatTargetG: number;
}

export interface NutritionTargetProfile {
  method: NutritionTargetMethod;
  goal: NutritionGoal;
  approach: NutritionApproach;
  ageYears: number;
  sexForEquation?: NutritionSexForEquation;
  heightCm?: number;
  currentWeightKg?: number;
  activityLevel?: NutritionActivityLevel;
}

export interface NutritionTargetInputs {
  ageYears: number;
  sexForEquation: NutritionSexForEquation;
  heightCm: number;
  currentWeightKg: number;
  activityLevel: NutritionActivityLevel;
  goal: NutritionGoal;
  approach: NutritionApproach;
}

export interface NutritionTargetValues {
  maintenanceCaloriesKcal: number;
  calorieAdjustmentPercent: number;
  calorieTargetKcal: number;
  proteinTargetG: number;
  carbTargetG: number;
  fatTargetG: number;
}

export interface NutritionChoice<T extends string> {
  value: T;
  label: string;
  description: string;
}

export const NUTRITION_GOALS: readonly NutritionChoice<NutritionGoal>[] = [
  {
    value: "lose_fat",
    label: "Lose fat",
    description: "Reduce bodyweight while keeping strength training in the plan.",
  },
  {
    value: "maintain",
    label: "Maintain weight",
    description: "Keep your current bodyweight while tracking nutrition.",
  },
  {
    value: "build_muscle",
    label: "Build muscle",
    description: "Support muscle gain with a steady or aggressive surplus.",
  },
  {
    value: "strength",
    label: "Improve strength",
    description: "Focus on training progress without planned weight change.",
  },
];

const APPROACHES_BY_GOAL: Record<
  NutritionGoal,
  readonly NutritionChoice<NutritionApproach>[]
> = {
  lose_fat: [
    {
      value: "balanced_deficit",
      label: "Balanced deficit",
      description: "A moderate calorie reduction intended to be easier to sustain.",
    },
    {
      value: "aggressive_deficit",
      label: "Aggressive deficit",
      description: "A larger calorie reduction; review progress and energy regularly.",
    },
  ],
  maintain: [
    {
      value: "maintenance",
      label: "Maintain",
      description: "Keep daily calories near the estimated maintenance level.",
    },
  ],
  build_muscle: [
    {
      value: "steady_gain",
      label: "Steady gain",
      description: "A smaller surplus to support gradual weight gain.",
    },
    {
      value: "aggressive_gain",
      label: "Aggressive gain",
      description: "A larger surplus to support faster weight gain.",
    },
  ],
  strength: [
    {
      value: "maintenance",
      label: "Maintain",
      description: "Keep daily calories near the estimated maintenance level.",
    },
  ],
};

export function getNutritionApproaches(
  goal: NutritionGoal,
): readonly NutritionChoice<NutritionApproach>[] {
  return APPROACHES_BY_GOAL[goal];
}

const CALORIE_ADJUSTMENT_PERCENT: Record<NutritionApproach, number> = {
  balanced_deficit: -10,
  aggressive_deficit: -20,
  maintenance: 0,
  steady_gain: 10,
  aggressive_gain: 20,
};

/**
 * Estimates adult maintenance energy using the 2023 National Academies EER
 * equations, then applies the explicitly selected goal approach. Macro values
 * are estimates and remain editable in the onboarding review and Settings.
 *
 * Source: https://www.nationalacademies.org/read/26818/chapter/18
 */
export function calculateNutritionTargets(
  input: NutritionTargetInputs,
): NutritionTargetValues {
  validateInputs(input);

  const maintenanceCaloriesKcal = roundToNearestTen(
    estimateAdultEnergyRequirement(input),
  );
  const calorieAdjustmentPercent = CALORIE_ADJUSTMENT_PERCENT[input.approach];
  const calorieTargetKcal = roundToNearestTen(
    maintenanceCaloriesKcal * (1 + calorieAdjustmentPercent / 100),
  );

  const proteinPerKg = input.goal === "lose_fat" ? 1.8 : 1.6;
  const proteinTargetG = Math.round(input.currentWeightKg * proteinPerKg);
  const fatTargetG = Math.round((calorieTargetKcal * 0.25) / 9);
  const remainingCalories =
    calorieTargetKcal - proteinTargetG * 4 - fatTargetG * 9;

  if (remainingCalories < 0) {
    throw new RangeError(
      "These inputs do not leave enough energy for positive carbohydrate targets. Review the approach or edit targets manually.",
    );
  }

  return {
    maintenanceCaloriesKcal,
    calorieTargetKcal,
    proteinTargetG,
    carbTargetG: Math.round(remainingCalories / 4),
    fatTargetG,
    calorieAdjustmentPercent,
  };
}

function estimateAdultEnergyRequirement({
  ageYears,
  sexForEquation,
  heightCm,
  currentWeightKg,
  activityLevel,
}: NutritionTargetInputs): number {
  const level = ACTIVITY_LEVEL_INDEX[activityLevel];

  if (sexForEquation === "female") {
    const intercepts = [584.9, 575.77, 710.25, 511.83];
    const heightCoefficients = [5.72, 6.6, 6.54, 9.07];
    const weightCoefficients = [11.71, 12.14, 12.34, 12.56];
    return (
      intercepts[level] -
      7.01 * ageYears +
      heightCoefficients[level] * heightCm +
      weightCoefficients[level] * currentWeightKg
    );
  }

  const intercepts = [753.07, 581.47, 1004.82, -517.88];
  const heightCoefficients = [6.5, 8.3, 6.52, 15.61];
  const weightCoefficients = [14.1, 14.94, 15.91, 19.11];
  return (
    intercepts[level] -
    10.83 * ageYears +
    heightCoefficients[level] * heightCm +
    weightCoefficients[level] * currentWeightKg
  );
}

const ACTIVITY_LEVEL_INDEX: Record<NutritionActivityLevel, number> = {
  sedentary: 0,
  low_active: 1,
  active: 2,
  very_active: 3,
};

function validateInputs(input: NutritionTargetInputs): void {
  if (!Number.isInteger(input.ageYears) || input.ageYears < 19) {
    throw new RangeError(
      "Automatic nutrition targets currently support adults aged 19 and older.",
    );
  }
  if (!Number.isFinite(input.heightCm) || input.heightCm <= 0) {
    throw new RangeError("Height must be a positive number of centimeters.");
  }
  if (!Number.isFinite(input.currentWeightKg) || input.currentWeightKg <= 0) {
    throw new RangeError("Weight must be a positive number of kilograms.");
  }
  if (input.sexForEquation !== "female" && input.sexForEquation !== "male") {
    throw new RangeError("Select the sex used by the energy equation.");
  }
  if (!(input.activityLevel in ACTIVITY_LEVEL_INDEX)) {
    throw new RangeError("Select a valid activity level.");
  }
  if (!Number.isFinite(CALORIE_ADJUSTMENT_PERCENT[input.approach])) {
    throw new RangeError("Select a valid nutrition approach.");
  }
  if (!getNutritionApproaches(input.goal).some(({ value }) => value === input.approach)) {
    throw new RangeError("Select an approach that matches your goal.");
  }
}

function roundToNearestTen(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(
      "These details do not produce a valid calorie estimate. Review the inputs or enter targets manually.",
    );
  }
  return Math.round(value / 10) * 10;
}
