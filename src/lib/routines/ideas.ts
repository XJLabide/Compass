import type { NewRoutine } from "@/lib/routines/create";
import { DOW_PRESETS, FALLBACK_BLOCK_ID } from "@/lib/routines/helpers";

export type RoutineIdea = NewRoutine & { note: string };

/**
 * Routines to start with. Nothing here is stored until it is tapped. One whose
 * time of day the user has removed is listed under "Anytime".
 */
export const ROUTINE_IDEAS: readonly RoutineIdea[] = [
  { name: "Drink water", note: "Every day", weekdays: DOW_PRESETS.daily, timeBlock: FALLBACK_BLOCK_ID },
  { name: "Stretch", note: "Every morning", weekdays: DOW_PRESETS.daily, timeBlock: "morning" },
  { name: "Make bed", note: "Every morning", weekdays: DOW_PRESETS.daily, timeBlock: "morning" },
  { name: "Read ten pages", note: "Before bed", weekdays: DOW_PRESETS.daily, timeBlock: "before-bed" },
  { name: "Tidy for ten minutes", note: "Weekdays", weekdays: DOW_PRESETS.weekdays, timeBlock: FALLBACK_BLOCK_ID },
];
