import type { DailyDoc } from "@/lib/db/types";

const LOGGED_FIELDS = [
  "bodyweightKg",
  "sleepHours",
  "sleepQuality",
  "calories",
  "proteinG",
  "carbsG",
  "fatG",
  "waterMl",
  "steps",
  "mood",
] as const satisfies readonly (keyof DailyDoc)[];

const WRITTEN_FIELDS = [
  "note",
  "struggles",
  "wins",
  "planTomorrow",
] as const satisfies readonly (keyof DailyDoc)[];

/**
 * True when the user logged something on the day. A daily doc can also exist
 * only to hold priorities or a review time, and that is not a log.
 */
export function hasDailyLog(daily: DailyDoc | null | undefined): boolean {
  if (!daily) return false;
  return (
    LOGGED_FIELDS.some((field) => daily[field] !== undefined) ||
    WRITTEN_FIELDS.some((field) => (daily[field] ?? "").trim().length > 0) ||
    (daily.loggedMeals?.length ?? 0) > 0
  );
}
