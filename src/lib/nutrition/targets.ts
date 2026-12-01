import {
  MAX_HEIGHT_CM,
  MAX_WEIGHT_KG,
  MIN_HEIGHT_CM,
  MIN_WEIGHT_KG,
} from "./measurements";

export type NutritionSexForEquation = "female" | "male";

export type NutritionActivityLevel =
  | "sedentary"
  | "low_active"
  | "active"
  | "very_active"
  | "extra_active";

export type NutritionGoal =
  | "lose_fat"
  | "recomp"
  | "maintain"
  | "build_muscle"
  | "strength";

export type NutritionApproach =
  | "recomp_small_deficit"
  | "balanced_deficit"
  | "aggressive_deficit"
  | "maintenance"
  | "steady_gain"
  | "aggressive_gain";

export type NutritionHeightUnit = "cm" | "ft_in";
export type NutritionWeightUnit = "kg" | "lb";

export type NutritionTargetMethod =
  | "manual"
  | "mifflin_st_jeor_1990"
  | "nasem_eer_2023";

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
  heightUnit?: NutritionHeightUnit;
  weightUnit?: NutritionWeightUnit;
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
  bmrCaloriesKcal: number;
  activityFactor: number;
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
    value: "recomp",
    label: "Lose fat + build muscle",
    description: "Improve body composition while prioritizing strength training and gradual progress.",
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
  recomp: [
    {
      value: "recomp_small_deficit",
      label: "Small deficit",
      description: "A modest reduction that leaves room to support strength training and recovery.",
    },
    {
      value: "maintenance",
      label: "Maintain",
      description: "Stay near estimated maintenance while training for gradual body recomposition.",
    },
  ],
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
  recomp_small_deficit: -5,
  balanced_deficit: -10,
  aggressive_deficit: -20,
  maintenance: 0,
  steady_gain: 10,
  aggressive_gain: 20,
};

/**
 * Estimates resting energy with Mifflin–St Jeor and multiplies it by the
 * selected activity factor. It then applies the selected goal approach.
 * Macro values remain estimates and editable in onboarding and Settings.
 *
 * Source: https://pubmed.ncbi.nlm.nih.gov/2305711/
 */
export function calculateNutritionTargets(
  input: NutritionTargetInputs,
): NutritionTargetValues {
  validateInputs(input);

  const estimatedBmr = estimateMifflinStJeorBmr(input);
  const bmrCaloriesKcal = roundCalories(estimatedBmr);
  const activityFactor = NUTRITION_ACTIVITY_FACTORS[input.activityLevel];
  const maintenanceCaloriesKcal = roundCalories(estimatedBmr * activityFactor);
  const calorieAdjustmentPercent = CALORIE_ADJUSTMENT_PERCENT[input.approach];
  const calorieTargetKcal = roundCalories(
    maintenanceCaloriesKcal * (1 + calorieAdjustmentPercent / 100),
  );

  const proteinPerKg =
    input.goal === "lose_fat" || input.goal === "recomp" ? 1.8 : 1.6;
  const proteinTargetG = Math.round(input.currentWeightKg * proteinPerKg);
  const fatCalories = calorieTargetKcal * 0.25;
  const fatTargetG = Math.round(fatCalories / 9);
  const remainingCalories =
    calorieTargetKcal - proteinTargetG * 4 - fatCalories;

  if (remainingCalories < 0) {
    throw new RangeError(
      "These inputs do not leave enough energy for positive carbohydrate targets. Review the approach or edit targets manually.",
    );
  }

  return {
    bmrCaloriesKcal,
    activityFactor,
    maintenanceCaloriesKcal,
    calorieTargetKcal,
    proteinTargetG,
    carbTargetG: Math.round(remainingCalories / 4),
    fatTargetG,
    calorieAdjustmentPercent,
  };
}

function estimateMifflinStJeorBmr({
  ageYears,
  sexForEquation,
  heightCm,
  currentWeightKg,
}: NutritionTargetInputs): number {
  return (
    10 * currentWeightKg +
    6.25 * heightCm -
    5 * ageYears +
    (sexForEquation === "male" ? 5 : -161)
  );
}

export const NUTRITION_ACTIVITY_FACTORS: Readonly<
  Record<NutritionActivityLevel, number>
> = {
  sedentary: 1.2,
  low_active: 1.375,
  active: 1.55,
  very_active: 1.725,
  extra_active: 1.9,
};

function validateInputs(input: NutritionTargetInputs): void {
  if (!Number.isInteger(input.ageYears) || input.ageYears < 19 || input.ageYears > 120) {
    throw new RangeError(
      "Automatic nutrition targets currently support adults aged 19 and older.",
    );
  }
  if (
    !Number.isFinite(input.heightCm) ||
    input.heightCm < MIN_HEIGHT_CM ||
    input.heightCm > MAX_HEIGHT_CM
  ) {
    throw new RangeError(
      `Height must be between ${MIN_HEIGHT_CM} and ${MAX_HEIGHT_CM} centimeters.`,
    );
  }
  if (
    !Number.isFinite(input.currentWeightKg) ||
    input.currentWeightKg < MIN_WEIGHT_KG ||
    input.currentWeightKg > MAX_WEIGHT_KG
  ) {
    throw new RangeError(
      `Weight must be between ${MIN_WEIGHT_KG} and ${MAX_WEIGHT_KG} kilograms.`,
    );
  }
  if (input.sexForEquation !== "female" && input.sexForEquation !== "male") {
    throw new RangeError("Select the sex used by the energy equation.");
  }
  if (!(input.activityLevel in NUTRITION_ACTIVITY_FACTORS)) {
    throw new RangeError("Select a valid activity level.");
  }
  if (!Number.isFinite(CALORIE_ADJUSTMENT_PERCENT[input.approach])) {
    throw new RangeError("Select a valid nutrition approach.");
  }
  if (!getNutritionApproaches(input.goal).some(({ value }) => value === input.approach)) {
    throw new RangeError("Select an approach that matches your goal.");
  }
}

function roundCalories(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(
      "These details do not produce a valid calorie estimate. Review the inputs or enter targets manually.",
    );
  }
  return Math.round(value);
}
