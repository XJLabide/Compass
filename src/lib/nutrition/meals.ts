import type { LoggedMealItem } from "@/lib/db/types";

export type MealCategory = LoggedMealItem["category"];

/** `log` names the button that logs to this meal. */
export const MEALS: { key: MealCategory; label: string; log: string }[] = [
  { key: "breakfast", label: "Breakfast", log: "Log breakfast" },
  { key: "lunch", label: "Lunch", log: "Log lunch" },
  { key: "dinner", label: "Dinner", log: "Log dinner" },
  { key: "snack", label: "Snacks", log: "Log a snack" },
];

export type NewMealItem = Omit<LoggedMealItem, "id" | "createdAt">;

/** The numbers a food has, whether it is logged or saved in the library. */
export type FoodNumbers = Pick<LoggedMealItem, "calories" | "proteinG" | "carbsG" | "fatG">;

export function sumFood(items: FoodNumbers[]): FoodNumbers {
  return items.reduce<FoodNumbers>(
    (sum, item) => ({
      calories: sum.calories + item.calories,
      proteinG: sum.proteinG + item.proteinG,
      carbsG: sum.carbsG + item.carbsG,
      fatG: sum.fatG + item.fatG,
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
}

/** "1,240" */
export function wholeNumber(value: number): string {
  return Math.round(value).toLocaleString();
}

/** "P 6g · C 0g · F 5g", never broken inside one of the three. */
export function macroLine({ proteinG, carbsG, fatG }: Omit<FoodNumbers, "calories">): string {
  const grams = (value: number) => Math.round(value * 10) / 10;
  return `P\u00a0${grams(proteinG)}g · C\u00a0${grams(carbsG)}g · F\u00a0${grams(fatG)}g`;
}
