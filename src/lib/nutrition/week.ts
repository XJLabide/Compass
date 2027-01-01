import { shiftLocalDate } from "@/components/checkin/DatePicker";
import type { DailyDoc, LocalDate } from "@/lib/db/types";
import { sumFood } from "@/lib/nutrition/meals";

/** Fewer days than this do not make a week worth showing. */
const MIN_DAYS = 3;

export interface DayCalories {
  date: LocalDate;
  /** 0 when nothing was logged. */
  calories: number;
}

/**
 * Calories for the seven days up to `date`, oldest first, or null while there
 * are too few. Days without food do not count towards the average, and neither
 * does today, which is not over.
 */
export function calorieWeek(
  earlier: Pick<DailyDoc, "localDate" | "calories" | "loggedMeals">[],
  date: LocalDate,
  calories: number,
  isToday: boolean,
): { days: DayCalories[]; average: number } | null {
  const known = new Map(
    earlier.map((day) => [
      day.localDate,
      day.calories ?? sumFood(day.loggedMeals ?? []).calories,
    ]),
  );
  known.set(date, calories);
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = shiftLocalDate(date, index - 6);
    return { date: day, calories: known.get(day) ?? 0 };
  });
  const counted = days.filter((day) => day.calories > 0 && !(isToday && day.date === date));
  if (counted.length < MIN_DAYS) return null;
  const total = counted.reduce((sum, day) => sum + day.calories, 0);
  return { days, average: total / counted.length };
}
