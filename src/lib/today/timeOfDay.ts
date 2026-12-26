/**
 * Time of day for the /today page, following the user's own waking hours
 * (`Profile.wakeTime` / `Profile.bedTime`, "HH:MM").
 */
export type DayBlock = "morning" | "midday" | "evening" | "night";

export const DEFAULT_WAKE_TIME = "07:00";
export const DEFAULT_BED_TIME = "23:00";

const DAY_MINUTES = 24 * 60;
const NOON_MINUTES = 12 * 60;
const EVENING_LENGTH_MINUTES = 4 * 60;
/** Waking between these times counts as a usual schedule, whose morning ends at noon. */
const USUAL_WAKE_FROM_MINUTES = 4 * 60;
const USUAL_WAKE_UNTIL_MINUTES = 10 * 60;

/** Localized "HH:MM" (24-hour) for a Date in a specific tz. Sorts as text. */
export function localTime(date: Date, tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
  } catch {
    return date.toTimeString().slice(0, 5);
  }
}

function toMinutes(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes < DAY_MINUTES ? minutes : null;
}

/** Minutes from one clock time forward to another, passing midnight if needed. */
function minutesForward(from: number, to: number): number {
  return (to - from + DAY_MINUTES) % DAY_MINUTES;
}

/**
 * - Morning: from waking until 12:00 or, on late or overnight schedules, for
 *   the first third of the waking hours.
 * - Midday: between morning and evening.
 * - Evening: the last 4 hours before bedtime.
 * - Night: after bedtime. Its second half counts as morning, so getting up
 *   before the usual wake time starts a new day instead of reviewing one.
 */
export function getDayBlock(
  now: Date,
  tz: string,
  hours: { wakeTime?: string; bedTime?: string } = {},
): DayBlock {
  const wake = toMinutes(hours.wakeTime ?? "") ?? toMinutes(DEFAULT_WAKE_TIME)!;
  const bed = toMinutes(hours.bedTime ?? "") ?? toMinutes(DEFAULT_BED_TIME)!;
  const awakeLength = minutesForward(wake, bed) || DAY_MINUTES;
  const sinceWaking = minutesForward(wake, toMinutes(localTime(now, tz)) ?? wake);

  if (sinceWaking >= awakeLength) {
    const sleepMidpoint = awakeLength + (DAY_MINUTES - awakeLength) / 2;
    return sinceWaking < sleepMidpoint ? "night" : "morning";
  }
  if (sinceWaking >= awakeLength - EVENING_LENGTH_MINUTES) return "evening";

  const isUsualWake =
    wake >= USUAL_WAKE_FROM_MINUTES && wake < USUAL_WAKE_UNTIL_MINUTES;
  const morningLength = isUsualWake ? NOON_MINUTES - wake : awakeLength / 3;
  return sinceWaking < morningLength ? "morning" : "midday";
}
