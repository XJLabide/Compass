import type { LoggedSet, UnitSystem } from "@/lib/db/types";
import {
  displayToKg,
  kgToDisplay,
  roundDisplayWeight,
  weightUnitLabel,
} from "@/lib/workout/units";

/** Most identical sets that can be logged at once. */
export const MAX_SETS_AT_ONCE = 10;
export const RPE_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/** The smallest pair of plates on a standard rack. */
const WEIGHT_STEP: Record<UnitSystem, number> = { metric: 2.5, imperial: 5 };

/** Stored kilograms as they are typed and read, in the user's unit. */
export function weightText(kg: number, unitSystem: UnitSystem): string {
  return String(roundDisplayWeight(kgToDisplay(kg, unitSystem)));
}

/** "82.5 kg × 8" */
export function setText({ weightKg, reps }: LoggedSet, unitSystem: UnitSystem): string {
  return `${weightText(weightKg, unitSystem)} ${weightUnitLabel(unitSystem)} × ${reps}`;
}

/** A typed number, or null while it is blank or not a number. */
export function parseTyped(value: string): number | null {
  const text = value.trim().replace(",", ".");
  if (text === "") return null;
  const number = Number(text);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function steppedWeight(value: string, direction: 1 | -1, unitSystem: UnitSystem): string {
  const next = roundDisplayWeight((parseTyped(value) ?? 0) + direction * WEIGHT_STEP[unitSystem]);
  return String(Math.max(0, next));
}

export function steppedReps(value: string, direction: 1 | -1): string {
  return String(Math.max(1, Math.floor(parseTyped(value) ?? 0) + direction));
}

/**
 * The typed weight in kilograms. A suggestion left as it was keeps its exact
 * stored weight, so pounds do not drift by rounding from set to set.
 */
export function typedWeightKg(
  value: string,
  unitSystem: UnitSystem,
  suggestedKg?: number,
): number | null {
  if (suggestedKg !== undefined && value === weightText(suggestedKg, unitSystem)) {
    return suggestedKg;
  }
  const typed = parseTyped(value);
  return typed === null ? null : displayToKg(typed, unitSystem);
}
