import type { DailyDoc, FavoriteFood, LoggedMealItem } from "@/lib/db/types";
import type { FoodNumbers, MealCategory } from "@/lib/nutrition/meals";

/** Common foods, for one base portion each. */
export const PRESETS = [
  { name: "Chicken breast", calories: 165, protein: 31, carbs: 0, fat: 3.6, base: 100, unit: "g" },
  { name: "White cooked rice", calories: 130, protein: 2.7, carbs: 28, fat: 0.3, base: 100, unit: "g" },
  { name: "Eggs", calories: 70, protein: 6, carbs: 0, fat: 5, base: 1, unit: "egg" },
  { name: "Banana", calories: 105, protein: 1.3, carbs: 27, fat: 0.3, base: 1, unit: "banana" },
  { name: "Protein Powder", calories: 120, protein: 24, carbs: 3, fat: 1.5, base: 1, unit: "scoop" },
] as const;

export type Preset = (typeof PRESETS)[number];

/** "Eggs", "Eggs (2 eggs)" or "Chicken breast (150g)" */
export function presetName(preset: Preset, portion: string): string {
  if (preset.unit === "g") return `${preset.name} (${portion}g)`;
  const count = Number(portion);
  if (count === preset.base) return preset.name;
  return `${preset.name} (${portion} ${preset.unit}${count === 1 ? "" : "s"})`;
}

/** How many days back to look for foods to log again. */
export const RECENT_FOOD_DAYS = 14;
export const QUICK_FOOD_COUNT = 4;

export interface QuickFood extends FoodNumbers {
  name: string;
}

const pick = ({ name, calories, proteinG, carbsG, fatG }: QuickFood): QuickFood => ({
  name,
  calories,
  proteinG,
  carbsG,
  fatG,
});

/**
 * Foods to log with one tap: the ones eaten most often lately, then saved
 * foods. Common foods stand in until there is either.
 */
export function quickFoods(
  days: Pick<DailyDoc, "localDate" | "loggedMeals">[],
  saved: FavoriteFood[],
): { foods: QuickFood[]; isFromYou: boolean } {
  const eaten = new Map<string, { food: QuickFood; count: number; lastDate: string }>();
  for (const { localDate, loggedMeals } of days) {
    for (const item of loggedMeals ?? []) {
      const key = item.name.trim().toLowerCase();
      const known = eaten.get(key);
      if (!known) {
        eaten.set(key, { food: pick(item), count: 1, lastDate: localDate });
        continue;
      }
      known.count += 1;
      if (localDate >= known.lastDate) {
        // The latest numbers, in case they were corrected.
        known.food = pick(item);
        known.lastDate = localDate;
      }
    }
  }
  const foods = [...eaten.values()]
    .sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate))
    .map(({ food }) => food);
  for (const food of saved) {
    if (!eaten.has(food.name.trim().toLowerCase())) foods.push(pick(food));
  }
  if (foods.length > 0) return { foods: foods.slice(0, QUICK_FOOD_COUNT), isFromYou: true };
  return {
    foods: PRESETS.slice(0, QUICK_FOOD_COUNT).map((preset) => ({
      name: presetName(preset, String(preset.base)),
      calories: preset.calories,
      proteinG: preset.protein,
      carbsG: preset.carbs,
      fatG: preset.fat,
    })),
    isFromYou: false,
  };
}

/** The meal people usually have at this hour. */
export function mealAtHour(hour: number): MealCategory {
  if (hour >= 4 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 17 && hour < 22) return "dinner";
  return "snack";
}

export function hourIn(timeZone: string, now = new Date()): number {
  try {
    return Number(
      new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone }).format(now),
    );
  } catch {
    return now.getHours();
  }
}

/** The food of one day, grouped by the meals that have any. */
export function foodByMeal(items: LoggedMealItem[]): Map<MealCategory, LoggedMealItem[]> {
  const meals = new Map<MealCategory, LoggedMealItem[]>();
  for (const item of items) meals.set(item.category, [...(meals.get(item.category) ?? []), item]);
  return meals;
}
