import type { UnitSystem } from "@/lib/db/types";

import type { NutritionHeightUnit, NutritionWeightUnit } from "./targets";

export const MIN_HEIGHT_CM = 90;
export const MAX_HEIGHT_CM = 250;
export const MIN_WEIGHT_KG = 25;
export const MAX_WEIGHT_KG = 350;

const CM_PER_INCH = 2.54;
const KG_PER_POUND = 0.45359237;

export interface NutritionHeightInputs {
  heightUnit: NutritionHeightUnit;
  heightCmInput: string;
  heightFeetInput: string;
  heightInchesInput: string;
}

export function defaultHeightUnit(unitSystem: UnitSystem): NutritionHeightUnit {
  return unitSystem === "imperial" ? "ft_in" : "cm";
}

export function defaultWeightUnit(unitSystem: UnitSystem): NutritionWeightUnit {
  return unitSystem === "imperial" ? "lb" : "kg";
}

export function heightInputsFor(
  heightCm: number,
  unit: NutritionHeightUnit,
): Pick<NutritionHeightInputs, "heightCmInput" | "heightFeetInput" | "heightInchesInput"> {
  if (!Number.isFinite(heightCm) || heightCm <= 0) {
    return { heightCmInput: "", heightFeetInput: "", heightInchesInput: "" };
  }
  if (unit === "cm") {
    return {
      heightCmInput: formatInput(heightCm),
      heightFeetInput: "",
      heightInchesInput: "",
    };
  }

  const totalInches = Math.round((heightCm / CM_PER_INCH) * 10) / 10;
  const feet = Math.floor(totalInches / 12);
  const inches = Math.round((totalInches - feet * 12) * 10) / 10;
  return {
    heightCmInput: "",
    heightFeetInput: String(feet),
    heightInchesInput: formatInput(inches),
  };
}

export function heightCmFromInputs({
  heightUnit,
  heightCmInput,
  heightFeetInput,
  heightInchesInput,
}: NutritionHeightInputs): number {
  if (heightUnit === "cm") {
    return heightCmInput.trim() ? Number(heightCmInput) : Number.NaN;
  }
  if (!heightFeetInput.trim() || !heightInchesInput.trim()) return Number.NaN;

  const feet = Number(heightFeetInput);
  const inches = Number(heightInchesInput);
  if (
    !Number.isInteger(feet) ||
    feet < 3 ||
    feet > 8 ||
    !Number.isFinite(inches) ||
    inches < 0 ||
    inches >= 12
  ) {
    return Number.NaN;
  }
  return (feet * 12 + inches) * CM_PER_INCH;
}

export function weightKgFromInput(value: string, unit: NutritionWeightUnit): number {
  if (!value.trim()) return Number.NaN;
  const numericValue = Number(value);
  return unit === "lb" ? numericValue * KG_PER_POUND : numericValue;
}

export function weightInputFor(weightKg: number, unit: NutritionWeightUnit): string {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return "";
  return formatInput(unit === "lb" ? weightKg / KG_PER_POUND : weightKg);
}

export function isPlausibleHeightCm(heightCm: number): boolean {
  return Number.isFinite(heightCm) && heightCm >= MIN_HEIGHT_CM && heightCm <= MAX_HEIGHT_CM;
}

export function isPlausibleWeightKg(weightKg: number): boolean {
  return Number.isFinite(weightKg) && weightKg >= MIN_WEIGHT_KG && weightKg <= MAX_WEIGHT_KG;
}

function formatInput(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return "";
  const factor = 10 ** decimals;
  return String(Math.round(value * factor) / factor);
}
