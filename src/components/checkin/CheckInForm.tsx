"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  deleteField,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type PartialWithFieldValue,
} from "firebase/firestore";
import clsx from "clsx";

import { useAuth } from "@/lib/auth/useAuth";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { hasDailyLog } from "@/lib/day/dailyLog";
import { useSidebar } from "@/lib/ui/sidebar-state";
import { dailyPath, profilePath } from "@/lib/db/paths";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import type { DailyDoc, Profile, LoggedMealItem, FavoriteFood } from "@/lib/db/types";
import MealLogger from "./MealLogger";
import {
  displayToKg,
  kgToDisplay,
  weightUnitLabel,
} from "@/lib/workout/units";

import Skeleton from "@/components/ui/Skeleton";
import RatingChip from "./RatingChip";
import StartDayPrompt from "@/components/day/StartDayPrompt";
import DatePicker, {
  backfillMinDate,
  isWithinBackfillWindow,
} from "./DatePicker";

/**
 * Daily check-in form.
 *
 * Renders all PRD §5.3 fields on one screen with a sticky submit footer that
 * sits above the bottom tab bar and respects the iOS safe-area inset.
 *
 * Data model:
 *   - One Firestore doc per `YYYY-MM-DD`, computed in the profile's IANA tz.
 *   - Only fields the user changed are written (`setDoc({merge:true})`), so
 *     everything else on the day's doc is left alone. Clearing a changed field
 *     removes it from the doc.
 *   - Display uses `profile.unitSystem`; storage is canonical (kg / g / ml).
 *
 * Snapshots keep refreshing the fields the user has not changed. Each date gets
 * its own form instance, so switching days starts from that day's data.
 */

export interface CheckInFormProps {
  profile: Profile;
  /**
   * Override the active `localDate`. When set (and within the 7-day backfill
   * window), the form operates on that day's doc instead of "today". The
   * parent passes a callback so the picker can change the URL `?date=` param.
   */
  initialLocalDate?: string;
  /**
   * Called when the user picks a different date in the backfill picker. The
   * parent is expected to update the URL (router.replace) so the selection
   * survives reload and back/forward.
   */
  onDateChange?: (next: string) => void;
  hideHeader?: boolean;
  hideDatePicker?: boolean;
  showMealLogger?: boolean;
}

type FormState = {
  bodyweight: string;
  sleepHours: string;
  sleepQuality: number | undefined;
  water: string;
  steps: string;
  mood: number | undefined;
  note: string;
  loggedMeals: LoggedMealItem[];
};

const EMPTY_STATE: FormState = {
  bodyweight: "",
  sleepHours: "",
  sleepQuality: undefined,
  water: "",
  steps: "",
  mood: undefined,
  note: "",
  loggedMeals: [],
};

/** "pending" is saved on this device and waiting to sync. */
type SaveState = "idle" | "saving" | "saved" | "pending" | "error";

const SAVED_INDICATOR_MS = 2000;
const ML_PER_FL_OZ = 29.5735; // US customary

const NUMBER_FIELDS = [
  ["bodyweight", "bodyweight"],
  ["sleepHours", "sleep"],
  ["water", "water"],
  ["steps", "steps"],
] as const;

function parseNumber(input: string): number | undefined {
  const trimmed = input.trim();
  if (trimmed === "") return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return undefined;
  return n;
}

function formatNumber(n: number | undefined, fractionDigits: number): string {
  if (n === undefined || !Number.isFinite(n)) return "";
  // Strip trailing zeros after rounding to keep inputs tidy.
  return Number(n.toFixed(fractionDigits)).toString();
}

/**
 * Format a Firestore `Timestamp` as a friendly "Saved {time ago}" string.
 * Falls back to an absolute time for anything older than a day.
 */
function formatSavedAt(updatedAt: DailyDoc["updatedAt"] | undefined): string | null {
  if (!updatedAt) return null;
  const date =
    typeof (updatedAt as { toDate?: () => Date }).toDate === "function"
      ? (updatedAt as unknown as { toDate: () => Date }).toDate()
      : null;
  if (!date) return null;
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.round(diffMs / 60_000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr ago`;
  return date.toLocaleDateString();
}

function formFromDoc(
  data: DailyDoc | null,
  unitSystem: Profile["unitSystem"],
): FormState {
  if (!data) return EMPTY_STATE;
  return {
    bodyweight:
      data.bodyweightKg !== undefined
        ? formatNumber(kgToDisplay(data.bodyweightKg, unitSystem), 1)
        : "",
    sleepHours: formatNumber(data.sleepHours, 2),
    sleepQuality: data.sleepQuality,
    water:
      data.waterMl !== undefined && unitSystem === "imperial"
        ? formatNumber(data.waterMl / ML_PER_FL_OZ, 1)
        : formatNumber(data.waterMl, 0),
    steps: formatNumber(data.steps, 0),
    mood: data.mood,
    note: data.note ?? "",
    loggedMeals: data.loggedMeals ?? [],
  };
}

export default function CheckInForm(props: CheckInFormProps) {
  const { activeDate: today, hasActiveDay } = useActiveDay();
  const minBackfill = useMemo(() => backfillMinDate(today), [today]);

  // Honor `initialLocalDate` only inside the 7-day backfill window, so a stale
  // URL can never write to an out-of-window doc.
  const { initialLocalDate } = props;
  const localDate =
    initialLocalDate &&
    isWithinBackfillWindow(initialLocalDate, today, minBackfill)
      ? initialLocalDate
      : today;

  // Earlier days can still be filled in after the day has ended.
  if (!hasActiveDay && localDate === today) {
    return (
      <div className="mt-4">
        <StartDayPrompt action="fill in your daily log" />
      </div>
    );
  }

  return (
    <DayForm
      key={localDate}
      {...props}
      localDate={localDate}
      today={today}
      minBackfill={minBackfill}
    />
  );
}

function DayForm({
  profile,
  onDateChange,
  hideHeader = false,
  hideDatePicker = false,
  showMealLogger = true,
  localDate,
  today,
  minBackfill,
}: CheckInFormProps & {
  localDate: string;
  today: string;
  minBackfill: string;
}) {
  const { user } = useAuth();

  // ---- Form state -----------------------------------------------------------
  const [state, setState] = useState<FormState>(EMPTY_STATE);
  /** Changed but not yet saved fields, each tagged with its latest edit. */
  const editsRef = useRef(new Map<keyof FormState, number>());
  const editCountRef = useRef(0);

  const [loaded, setLoaded] = useState(false);
  const [existing, setExisting] = useState<DailyDoc | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    return onSnapshot(
      dailyPath(user.uid, localDate),
      (snap) => {
        const data = snap.exists() ? (snap.data() ?? null) : null;
        setExisting(data);
        setLoadError(null);
        setState((prev) => {
          const next = formFromDoc(data, profile.unitSystem);
          const unsaved = Object.fromEntries(
            Array.from(editsRef.current.keys(), (key) => [key, prev[key]]),
          );
          return { ...next, ...unsaved };
        });
        setLoaded(true);
      },
      (err) => {
        setLoadError(err.message);
        setLoaded(true);
      },
    );
  }, [user?.uid, localDate, profile.unitSystem]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  // ---- Handlers --------------------------------------------------------------
  const setField = useCallback(
    <K extends keyof FormState>(key: K, value: FormState[K]) => {
      editsRef.current.set(key, ++editCountRef.current);
      setState((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const handleText = useCallback(
    (key: keyof FormState) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setField(key, e.target.value as FormState[typeof key]);
    },
    [setField],
  );

  const handleUpdateMeals = useCallback(
    (newMeals: LoggedMealItem[]) => {
      setField("loggedMeals", newMeals);
    },
    [setField],
  );

  const handleUpdateProfileFavorites = useCallback(
    async (newFavorites: FavoriteFood[]) => {
      if (!user?.uid) return;
      try {
        await setDoc(
          profilePath(user.uid),
          {
            favoriteFoods: newFavorites,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      } catch (err) {
        console.error("Failed to update favorites:", err);
      }
    },
    [user?.uid],
  );

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user?.uid || !loaded) return;

    const submitted = new Map(editsRef.current);
    const invalid = NUMBER_FIELDS.find(
      ([key]) =>
        submitted.has(key) &&
        state[key].trim() !== "" &&
        parseNumber(state[key]) === undefined,
    );
    if (invalid) {
      setSaveState("error");
      setSaveError(`Enter a number for ${invalid[1]}.`);
      return;
    }

    setSaveState("saving");
    setSaveError(null);

    const payload: PartialWithFieldValue<DailyDoc> = {
      localDate,
      updatedAt: serverTimestamp(),
    };
    const orRemove = (value: number | undefined) => value ?? deleteField();
    const number = (input: string, convert: (n: number) => number) => {
      const n = parseNumber(input);
      return n === undefined ? deleteField() : convert(n);
    };

    if (submitted.has("bodyweight")) {
      payload.bodyweightKg = number(state.bodyweight, (n) =>
        displayToKg(n, profile.unitSystem),
      );
    }
    if (submitted.has("sleepHours")) {
      payload.sleepHours = number(state.sleepHours, (n) => n);
    }
    if (submitted.has("sleepQuality")) {
      payload.sleepQuality = orRemove(state.sleepQuality);
    }
    if (submitted.has("water")) {
      payload.waterMl = number(state.water, (n) =>
        Math.round(profile.unitSystem === "imperial" ? n * ML_PER_FL_OZ : n),
      );
    }
    if (submitted.has("steps")) {
      payload.steps = number(state.steps, Math.round);
    }
    if (submitted.has("mood")) payload.mood = orRemove(state.mood);
    if (submitted.has("note")) {
      payload.note = state.note.trim() || deleteField();
    }
    // Only when meals are edited here; otherwise a save would overwrite food
    // logged on the Nutrition page meanwhile.
    if (submitted.has("loggedMeals")) {
      payload.loggedMeals = state.loggedMeals;
      payload.calories = state.loggedMeals.reduce((sum, m) => sum + m.calories, 0);
      payload.proteinG = state.loggedMeals.reduce((sum, m) => sum + m.proteinG, 0);
      payload.carbsG = state.loggedMeals.reduce((sum, m) => sum + m.carbsG, 0);
      payload.fatG = state.loggedMeals.reduce((sum, m) => sum + m.fatG, 0);
    }

    const fail = (err: unknown) => {
      setSaveState("error");
      setSaveError(err instanceof Error ? err.message : "Failed to save.");
    };

    try {
      const write = setDoc(dailyPath(user.uid, localDate), payload, { merge: true });
      write.then(() => {
        // Fields edited again while saving stay marked as unsaved.
        submitted.forEach((edit, key) => {
          if (editsRef.current.get(key) === edit) editsRef.current.delete(key);
        });
      }, fail);
      setSaveState(await waitForWriteAcknowledgement(write));
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      savedTimerRef.current = setTimeout(() => {
        setSaveState((s) => (s === "saved" || s === "pending" ? "idle" : s));
      }, SAVED_INDICATOR_MS);
    } catch (err) {
      fail(err);
    }
  };

  // ---- Derived display labels -----------------------------------------------
  const weightLabel = weightUnitLabel(profile.unitSystem);
  const waterUnitLabel = profile.unitSystem === "imperial" ? "fl oz" : "ml";
  const savedAgo = formatSavedAt(existing?.updatedAt);
  const alertClass = "mt-4 text-sm text-rose-300";

  return (
    <form onSubmit={handleSubmit} className="pb-32" noValidate>
      {!hideHeader && (
        <header className="flex items-baseline justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-semibold tracking-tight text-white">
              Daily log
            </h1>
            <p className="mt-1 text-sm text-neutral-400">
              {localDate === today ? "Today" : "Past day"} · {localDate}
            </p>
          </div>
          {savedAgo ? (
            <span aria-live="polite" className="text-xs text-neutral-400">
              Saved {savedAgo}
            </span>
          ) : null}
        </header>
      )}

      {loadError ? (
        <p role="alert" className={alertClass}>
          Couldn&apos;t load this day. You can still type and save. {loadError}
        </p>
      ) : null}

      {!hideDatePicker && (
        <div className="mt-4">
          <DatePicker
            value={localDate}
            today={today}
            min={minBackfill}
            onPick={(next) => onDateChange?.(next)}
          />
        </div>
      )}

      {/* The hidden fields hold the card's height while the day loads. */}
      <div className="relative mt-4">
        {!loaded && (
          <div role="status" className="absolute inset-0">
            <span className="sr-only">Loading daily log</span>
            <Skeleton className="h-full w-full rounded-2xl" />
          </div>
        )}
        <div className={clsx("space-y-4", !loaded && "invisible")}>
          <div className="space-y-5 rounded-2xl bg-[#18181a] p-5 sm:p-6">
            <div className="grid grid-cols-2 gap-3">
              <NumericField
                id="checkin-bodyweight"
                label="Bodyweight"
                unit={weightLabel}
                value={state.bodyweight}
                onChange={handleText("bodyweight")}
              />
              <NumericField
                id="checkin-sleep-hours"
                label="Sleep"
                unit="hours"
                value={state.sleepHours}
                onChange={handleText("sleepHours")}
              />
            </div>

            <RatingChip
              id="checkin-sleep-quality"
              label="Sleep quality"
              value={state.sleepQuality}
              onChange={(v) => setField("sleepQuality", v)}
            />

            <div className="grid grid-cols-2 gap-3">
              <NumericField
                id="checkin-water"
                label="Water"
                unit={waterUnitLabel}
                value={state.water}
                onChange={handleText("water")}
              />
              <NumericField
                id="checkin-steps"
                label="Steps"
                unit=""
                value={state.steps}
                onChange={handleText("steps")}
              />
            </div>

            <RatingChip
              id="checkin-mood"
              label="Mood"
              value={state.mood}
              onChange={(v) => setField("mood", v)}
            />

            <div>
              <label
                htmlFor="checkin-note"
                className="block text-sm font-medium text-neutral-200"
              >
                Note
              </label>
              <textarea
                id="checkin-note"
                value={state.note}
                onChange={handleText("note")}
                rows={3}
                className={clsx(FIELD_CLASS, "py-2")}
                placeholder="How did today feel?"
              />
            </div>
          </div>

          {/* Without the day's meals loaded, saving here would replace them. */}
          {showMealLogger && !loadError && (
            <section>
              <h2 className="mb-3 text-xl font-semibold text-white">
                Nutrition and meals
              </h2>
              <MealLogger
                loggedMeals={state.loggedMeals}
                profile={profile}
                onUpdateMeals={handleUpdateMeals}
                onUpdateProfileFavorites={handleUpdateProfileFavorites}
              />
            </section>
          )}
        </div>
      </div>

      {saveError ? (
        <p role="alert" className={alertClass}>
          {saveError}
        </p>
      ) : null}

      <MobileSubmitFooter>
        <button
          type="submit"
          disabled={!loaded || saveState === "saving"}
          className={clsx(SUBMIT_BUTTON_CLASS, "w-full")}
        >
          {saveState === "saving"
            ? "Saving…"
            : saveState === "saved"
              ? "Saved"
              : saveState === "pending"
                ? "Saved on this device"
                : hasDailyLog(existing)
                  ? "Update daily log"
                  : "Save daily log"}
        </button>
      </MobileSubmitFooter>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Local UI helpers
// ---------------------------------------------------------------------------

/**
 * Sticky submit footer that floats above the mobile bottom tab bar on small
 * screens, and sits at the natural viewport bottom (bottom-4) on md+ where
 * there is no bottom tab bar.
 *
 * On md+ the footer respects the sidebar width — `inset-x-0` alone would span
 * the full viewport including the sidebar slot, causing `mx-auto` to land
 * off-center against the visible content. We mirror `SidebarAwareMain`'s
 * left offset so the centering line up with the form.
 */
function MobileSubmitFooter({ children }: { children: React.ReactNode }) {
  const { collapsed } = useSidebar();
  return (
    <>
      {/* Mobile: fixed above the 56px tab bar + safe-area inset */}
      <div
        className="fixed inset-x-0 z-30 mx-auto max-w-md px-3 pt-3 md:hidden"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 56px)" }}
      >
        <div className="rounded-full bg-bg/95 shadow-md shadow-black/30">
          {children}
        </div>
      </div>

      {/* md+: shifted right by sidebar width so the auto-center sits over the form */}
      <div
        className={clsx(
          "hidden md:block fixed bottom-4 right-0 z-30 px-8",
          collapsed ? "md:left-16" : "md:left-56",
        )}
      >
        <div className="mx-auto max-w-3xl lg:max-w-5xl xl:max-w-6xl">
          <div className="rounded-full bg-bg/95 shadow-md shadow-black/30">
            {children}
          </div>
        </div>
      </div>
    </>
  );
}

const FIELD_CLASS =
  "mt-2 block w-full rounded-lg border border-transparent bg-[#202023] px-3 text-sm text-neutral-100 placeholder:text-neutral-400 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40";

interface NumericFieldProps {
  id: string;
  label: string;
  unit: string;
  value: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
}

function NumericField({ id, label, unit, value, onChange }: NumericFieldProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className="flex items-baseline justify-between text-sm font-medium text-neutral-200"
      >
        <span>{label}</span>
        {unit ? <span className="text-xs text-neutral-400">{unit}</span> : null}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={onChange}
        className={clsx(FIELD_CLASS, "h-11 tabular-nums")}
      />
    </div>
  );
}
