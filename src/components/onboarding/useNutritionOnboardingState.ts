"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { detectTimezone } from "@/components/settings/TimezoneSelect";
import {
  defaultHeightUnit,
  defaultWeightUnit,
  heightCmFromInputs,
  heightInputsFor,
  isPlausibleHeightCm,
  isPlausibleWeightKg,
  weightInputFor,
  weightKgFromInput,
} from "@/lib/nutrition/measurements";
import {
  calculateNutritionTargets,
  getNutritionApproaches,
  type NutritionActivityLevel,
  type NutritionApproach,
  type NutritionGoal,
  type NutritionHeightUnit,
  type NutritionMacroTargets,
  type NutritionSexForEquation,
  type NutritionTargetProfile,
  type NutritionTargetValues,
  type NutritionWeightUnit,
} from "@/lib/nutrition/targets";
import type { Profile, UnitSystem } from "@/lib/db/types";

export type NutritionOnboardingStep = 1 | 2 | 3 | 4 | 5 | 6;

export interface NutritionOnboardingData {
  displayName: string;
  unitSystem: UnitSystem;
  timezone: string;
  currency: string;
  nutritionGoal: NutritionGoal | null;
  nutritionApproach: NutritionApproach | null;
  ageYears: string;
  sexForEquation: NutritionSexForEquation | null;
  heightUnit: NutritionHeightUnit;
  heightCmInput: string;
  heightFeetInput: string;
  heightInchesInput: string;
  heightUnitCustomized: boolean;
  weightUnit: NutritionWeightUnit;
  weightInput: string;
  weightUnitCustomized: boolean;
  activityLevel: NutritionActivityLevel | null;
  existingTargets: NutritionMacroTargets;
  targetOverrides: NutritionMacroTargets | null;
}

interface Calculation {
  targets: NutritionTargetValues | null;
  error: string | null;
}

interface UseNutritionOnboardingStateArgs {
  profile: Profile | null;
  profileLoaded: boolean;
  userId: string | undefined;
  userDisplayName: string | undefined;
  userEmail: string | undefined;
}

export function useNutritionOnboardingState({
  profile,
  profileLoaded,
  userId,
  userDisplayName,
  userEmail,
}: UseNutritionOnboardingStateArgs) {
  const [step, setStep] = useState<NutritionOnboardingStep>(1);
  const [data, setData] = useState<NutritionOnboardingData>(emptyData);
  const initializedUser = useRef<string | null>(null);

  useEffect(() => {
    if (!profileLoaded || !userId || !profile || initializedUser.current === userId) {
      return;
    }
    initializedUser.current = userId;
    setData(createInitialData(profile, userDisplayName, userEmail));
    setStep(profile.onboarded === true ? 3 : 1);
  }, [profile, profileLoaded, userEmail, userDisplayName, userId]);

  const initialized = Boolean(userId && initializedUser.current === userId);
  const ageYears = Number(data.ageYears);
  const hasAge =
    data.ageYears.trim() !== "" && Number.isInteger(ageYears) && ageYears >= 1;
  const isManualTargetMode = hasAge && ageYears < 19;
  const isAdultTargetMode = hasAge && ageYears >= 19;
  const heightCm = heightCmFromInputs(data);
  const currentWeightKg = weightKgFromInput(data.weightInput, data.weightUnit);
  const heightIsPlausible = isPlausibleHeightCm(heightCm);
  const weightIsPlausible = isPlausibleWeightKg(currentWeightKg);
  const hasAutomaticInputs =
    isAdultTargetMode &&
    data.sexForEquation !== null &&
    heightIsPlausible &&
    weightIsPlausible &&
    data.activityLevel !== null &&
    data.nutritionGoal !== null &&
    data.nutritionApproach !== null;

  const calculation = useMemo<Calculation>(() => {
    if (
      !hasAutomaticInputs ||
      !data.sexForEquation ||
      !data.activityLevel ||
      !data.nutritionGoal ||
      !data.nutritionApproach
    ) {
      return { targets: null, error: null };
    }
    try {
      return {
        targets: calculateNutritionTargets({
          ageYears,
          sexForEquation: data.sexForEquation,
          heightCm,
          currentWeightKg,
          activityLevel: data.activityLevel,
          goal: data.nutritionGoal,
          approach: data.nutritionApproach,
        }),
        error: null,
      };
    } catch (error) {
      return {
        targets: null,
        error: error instanceof Error ? error.message : "Could not calculate targets from these details.",
      };
    }
  }, [
    ageYears,
    currentWeightKg,
    data.activityLevel,
    data.nutritionApproach,
    data.nutritionGoal,
    data.sexForEquation,
    hasAutomaticInputs,
    heightCm,
  ]);

  const targetValues =
    data.targetOverrides ??
    (isManualTargetMode ? data.existingTargets : macroTargetValues(calculation.targets));
  const manualTargetsValid = targetsAreValid(targetValues);

  const update = (patch: Partial<NutritionOnboardingData>) => {
    const calculationFields: (keyof NutritionOnboardingData)[] = [
      "nutritionGoal",
      "nutritionApproach",
      "ageYears",
      "sexForEquation",
      "heightUnit",
      "heightCmInput",
      "heightFeetInput",
      "heightInchesInput",
      "weightUnit",
      "weightInput",
      "activityLevel",
    ];
    const recalculatesTargets = Object.keys(patch).some((key) =>
      calculationFields.includes(key as keyof NutritionOnboardingData),
    );
    setData((current) => ({
      ...current,
      ...patch,
      ...(recalculatesTargets ? { targetOverrides: null } : {}),
    }));
  };

  const changeHeightUnit = (heightUnit: NutritionHeightUnit) => {
    if (heightUnit === data.heightUnit) return;
    setData((current) => ({
      ...current,
      heightUnit,
      ...heightInputsFor(heightCm, heightUnit),
      heightUnitCustomized: true,
      targetOverrides: null,
    }));
  };

  const changeWeightUnit = (weightUnit: NutritionWeightUnit) => {
    if (weightUnit === data.weightUnit) return;
    setData((current) => ({
      ...current,
      weightUnit,
      weightInput: weightInputFor(currentWeightKg, weightUnit),
      weightUnitCustomized: true,
      targetOverrides: null,
    }));
  };

  const changeUnitSystem = (unitSystem: UnitSystem) => {
    if (unitSystem === data.unitSystem) return;
    setData((current) => {
      const heightUnit = current.heightUnitCustomized
        ? current.heightUnit
        : defaultHeightUnit(unitSystem);
      const weightUnit = current.weightUnitCustomized
        ? current.weightUnit
        : defaultWeightUnit(unitSystem);
      return {
        ...current,
        unitSystem,
        heightUnit,
        ...heightInputsFor(heightCmFromInputs(current), heightUnit),
        weightUnit,
        weightInput: weightInputFor(
          weightKgFromInput(current.weightInput, current.weightUnit),
          weightUnit,
        ),
      };
    });
  };

  const changeTarget = (field: keyof NutritionMacroTargets, value: number) => {
    setData((current) => {
      const startingValues =
        current.targetOverrides ??
        (isManualTargetMode
          ? current.existingTargets
          : macroTargetValues(calculation.targets));
      if (!startingValues) return current;
      return {
        ...current,
        targetOverrides: { ...startingValues, [field]: value },
      };
    });
  };

  const canContinue = (() => {
    switch (step) {
      case 1:
        return true;
      case 2:
        return isValidTimezone(data.timezone) && data.currency.trim().length > 0;
      case 3:
        return Boolean(data.nutritionGoal && data.nutritionApproach);
      case 4:
        return (
          hasAge &&
          ageYears <= 120 &&
          (isManualTargetMode ||
            (isAdultTargetMode &&
              Boolean(data.sexForEquation) &&
              heightIsPlausible &&
              weightIsPlausible))
        );
      case 5:
        return isManualTargetMode ? manualTargetsValid : Boolean(data.activityLevel);
      case 6:
        return (
          manualTargetsValid &&
          (!isAdultTargetMode || Boolean(calculation.targets)) &&
          calculation.error === null
        );
    }
  })();

  return {
    step,
    setStep,
    data,
    update,
    changeUnitSystem,
    changeHeightUnit,
    changeWeightUnit,
    changeTarget,
    initialized,
    ageYears,
    hasAge,
    isManualTargetMode,
    isAdultTargetMode,
    heightCm,
    currentWeightKg,
    calculation,
    targetValues,
    manualTargetsValid,
    canContinue,
  };
}

function macroTargetValues(
  targets: NutritionTargetValues | null,
): NutritionMacroTargets | null {
  if (!targets) return null;
  return {
    calorieTargetKcal: targets.calorieTargetKcal,
    proteinTargetG: targets.proteinTargetG,
    carbTargetG: targets.carbTargetG,
    fatTargetG: targets.fatTargetG,
  };
}

function targetsAreValid(targets: NutritionMacroTargets | null): boolean {
  if (!targets) return false;
  return (
    Number.isFinite(targets.calorieTargetKcal) &&
    targets.calorieTargetKcal > 0 &&
    Number.isFinite(targets.proteinTargetG) &&
    targets.proteinTargetG > 0 &&
    Number.isFinite(targets.carbTargetG) &&
    targets.carbTargetG > 0 &&
    Number.isFinite(targets.fatTargetG) &&
    targets.fatTargetG > 0
  );
}

function savedTargets(profile: Profile): NutritionMacroTargets {
  return {
    calorieTargetKcal: profile.calorieTargetKcal ?? 0,
    proteinTargetG: profile.proteinTargetG ?? 0,
    carbTargetG: profile.carbTargetG ?? 0,
    fatTargetG: profile.fatTargetG ?? 0,
  };
}

function createInitialData(
  profile: Profile,
  userDisplayName: string | undefined,
  userEmail: string | undefined,
): NutritionOnboardingData {
  const targetProfile = profile.nutritionTargetProfile;
  const unitSystem = profile.unitSystem ?? "imperial";
  const heightUnit = targetProfile?.heightUnit ?? defaultHeightUnit(unitSystem);
  const weightUnit = targetProfile?.weightUnit ?? defaultWeightUnit(unitSystem);
  const heightInputs = heightInputsFor(targetProfile?.heightCm ?? Number.NaN, heightUnit);
  return {
    displayName:
      profile.displayName?.trim() || userDisplayName || userEmail?.split("@")[0] || "",
    unitSystem,
    timezone: profile.timezone || detectTimezone(),
    currency: profile.currency ?? "PHP",
    nutritionGoal: targetProfile?.goal ?? null,
    nutritionApproach: targetProfile?.approach ?? null,
    ageYears: targetProfile ? String(targetProfile.ageYears) : "",
    sexForEquation: targetProfile?.sexForEquation ?? null,
    heightUnit,
    ...heightInputs,
    heightUnitCustomized: targetProfile?.heightUnit !== undefined,
    weightUnit,
    weightInput:
      targetProfile?.currentWeightKg !== undefined
        ? weightInputFor(targetProfile.currentWeightKg, weightUnit)
        : "",
    weightUnitCustomized: targetProfile?.weightUnit !== undefined,
    activityLevel: targetProfile?.activityLevel ?? null,
    existingTargets: savedTargets(profile),
    targetOverrides: null,
  };
}

function emptyData(): NutritionOnboardingData {
  return {
    displayName: "",
    unitSystem: "imperial",
    timezone: "UTC",
    currency: "PHP",
    nutritionGoal: null,
    nutritionApproach: null,
    ageYears: "",
    sexForEquation: null,
    heightUnit: "ft_in",
    heightCmInput: "",
    heightFeetInput: "",
    heightInchesInput: "",
    heightUnitCustomized: false,
    weightUnit: "lb",
    weightInput: "",
    weightUnitCustomized: false,
    activityLevel: null,
    existingTargets: {
      calorieTargetKcal: 0,
      proteinTargetG: 0,
      carbTargetG: 0,
      fatTargetG: 0,
    },
    targetOverrides: null,
  };
}

export function isValidTimezone(timezone: string): boolean {
  if (!timezone.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format();
    return true;
  } catch {
    return false;
  }
}
