"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { serverTimestamp, setDoc, type PartialWithFieldValue } from "firebase/firestore";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Globe,
  Ruler,
  Target,
  User as UserIcon,
} from "lucide-react";

import { detectTimezone } from "@/components/settings/TimezoneSelect";
import TargetInput from "@/components/settings/TargetInput";
import { REPORTING_CURRENCY_OPTIONS } from "@/lib/money/currency";
import {
  isPlausibleHeightCm,
  isPlausibleWeightKg,
  MAX_HEIGHT_CM,
  MAX_WEIGHT_KG,
  MIN_HEIGHT_CM,
  MIN_WEIGHT_KG,
} from "@/lib/nutrition/measurements";
import {
  getNutritionApproaches,
  NUTRITION_GOALS,
  type NutritionActivityLevel,
  type NutritionApproach,
  type NutritionGoal,
  type NutritionHeightUnit,
  type NutritionMacroTargets,
  type NutritionTargetProfile,
  type NutritionTargetValues,
  type NutritionSexForEquation,
  type NutritionWeightUnit,
} from "@/lib/nutrition/targets";
import { useAuth } from "@/lib/auth/useAuth";
import { useUserData } from "@/lib/data/UserDataProvider";
import { profilePath } from "@/lib/db/paths";
import type { Profile, UnitSystem } from "@/lib/db/types";
import { computeLocalDate } from "@/lib/workout/scheduling";
import { useBodyScrollLock } from "@/lib/ui/useBodyScrollLock";
import {
  isValidTimezone,
  useNutritionOnboardingState,
  type NutritionOnboardingData,
  type NutritionOnboardingStep,
} from "@/components/onboarding/useNutritionOnboardingState";

const STEP_COUNT = 6;
const STEP_LABELS: Record<NutritionOnboardingStep, string> = {
  1: "Profile",
  2: "Preferences",
  3: "Nutrition goal",
  4: "Your details",
  5: "Typical activity",
  6: "Review targets",
};
const PROFILE_SAVE_TIMEOUT_MS = 10_000;
const DIALOG_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const ACTIVITY_CHOICES: {
  value: NutritionActivityLevel;
  label: string;
  description: string;
}[] = [
  {
    value: "sedentary",
    label: "Mostly sitting",
    description: "Mostly seated; little planned exercise.",
  },
  {
    value: "low_active",
    label: "Lightly active",
    description: "Walking and 1–3 active days per week.",
  },
  {
    value: "active",
    label: "Active",
    description: "Regular movement or 3–5 workouts weekly.",
  },
  {
    value: "very_active",
    label: "Very active",
    description: "Training or activity 6–7 days a week.",
  },
  {
    value: "extra_active",
    label: "Extra active",
    description: "Demanding work plus hard training.",
  },
];

function displayGoal(goal: NutritionGoal | null): string {
  return NUTRITION_GOALS.find((option) => option.value === goal)?.label ?? "";
}

function displayApproach(
  goal: NutritionGoal | null,
  approach: NutritionApproach | null,
): string {
  if (!goal || !approach) return "";
  return getNutritionApproaches(goal).find((option) => option.value === approach)?.label ?? "";
}

function heightDescription(data: NutritionOnboardingData): string {
  return data.heightUnit === "cm"
    ? `${data.heightCmInput} cm`
    : `${data.heightFeetInput} ft ${data.heightInchesInput} in`;
}

function weightDescription(data: NutritionOnboardingData): string {
  return `${data.weightInput} ${data.weightUnit}`;
}

export default function OnboardingWizard() {
  const { user } = useAuth();
  const { profile, profileLoaded } = useUserData();
  const router = useRouter();
  const pathname = usePathname();
  const {
    step,
    setStep,
    data,
    update: updateDraft,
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
  } = useNutritionOnboardingState({
    profile,
    profileLoaded,
    userId: user?.uid,
    userDisplayName: user?.displayName ?? undefined,
    userEmail: user?.email ?? undefined,
  });
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const profileSetupComplete = profile?.onboarded === true;
  const nutritionSetupComplete = profile?.nutritionSetupComplete === true;
  const nutritionRoute = pathname === "/nutrition" || pathname.startsWith("/nutrition/");
  const flowComplete =
    completed ||
    (profileSetupComplete && !nutritionRoute) ||
    (profileSetupComplete && nutritionSetupComplete && !saving && !error);
  const shouldShow =
    initialized &&
    profileLoaded &&
    Boolean(user) &&
    Boolean(profile) &&
    !flowComplete;
  useBodyScrollLock(shouldShow);

  useEffect(() => {
    if (shouldShow) {
      dialogRef.current
        ?.querySelector<HTMLElement>(DIALOG_FOCUSABLE_SELECTOR)
        ?.focus();
    }
  }, [shouldShow]);

  const update = (patch: Partial<NutritionOnboardingData>) => {
    setError(null);
    updateDraft(patch);
  };

  const trapDialogFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE_SELECTOR),
    );
    if (focusable.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const focusIsOutsideDialog = !dialog.contains(document.activeElement);
    if (event.shiftKey && (document.activeElement === first || focusIsOutsideDialog)) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (document.activeElement === last || focusIsOutsideDialog)
    ) {
      event.preventDefault();
      first.focus();
    }
  };

  const setupStartsAt: NutritionOnboardingStep = profileSetupComplete ? 3 : 1;

  const goTo = (next: NutritionOnboardingStep) => {
    setError(null);
    setStep(next);
  };

  const finish = async (event: FormEvent) => {
    event.preventDefault();
    if (!user?.uid || saving || !targetValues || !manualTargetsValid) return;
    const activeUser = user;
    if (!data.nutritionGoal || !data.nutritionApproach || !hasAge) return;

    const targetProfile: NutritionTargetProfile = isManualTargetMode
      ? {
          method: "manual",
          goal: data.nutritionGoal,
          approach: data.nutritionApproach,
          ageYears,
        }
      : {
          method: "mifflin_st_jeor_1990",
          goal: data.nutritionGoal,
          approach: data.nutritionApproach,
          ageYears,
          heightUnit: data.heightUnit,
          weightUnit: data.weightUnit,
          sexForEquation: data.sexForEquation ?? undefined,
          heightCm,
          currentWeightKg,
          activityLevel: data.activityLevel ?? undefined,
        };

    setSaving(true);
    setError(null);
    try {
      const payload: PartialWithFieldValue<Profile> = {
        displayName: data.displayName.trim() || activeUser.displayName?.trim() || "Athlete",
        unitSystem: data.unitSystem,
        timezone: data.timezone,
        currency: data.currency,
        onboarded: true,
        nutritionSetupComplete: true,
        nutritionTargetProfile: targetProfile,
        activeDayDate: computeLocalDate(new Date(), data.timezone),
        calorieTargetKcal: targetValues.calorieTargetKcal,
        proteinTargetG: targetValues.proteinTargetG,
        carbTargetG: targetValues.carbTargetG,
        fatTargetG: targetValues.fatTargetG,
        updatedAt: serverTimestamp(),
      };
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          setDoc(profilePath(activeUser.uid), payload, { merge: true }),
          new Promise<never>((_, reject) => {
            timeoutId = setTimeout(
              () =>
                reject(
                  new Error(
                    "The profile save is taking too long. Check your connection and try again.",
                  ),
                ),
              PROFILE_SAVE_TIMEOUT_MS,
            );
          }),
        ]);
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
      setCompleted(true);
      router.replace("/nutrition");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save your profile.");
    } finally {
      setSaving(false);
    }
  };

  if (!shouldShow) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        tabIndex={-1}
        onKeyDown={trapDialogFocus}
        className="relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border bg-panel p-4 sm:max-h-[calc(100dvh-2.5rem)] sm:p-7"
      >
        <header className="flex items-center gap-3 border-b border-border pb-4">
          <div className="flex h-8 w-8 items-center justify-center text-accent">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <h2 id="onboarding-title" className="text-lg font-semibold text-neutral-100">
              {profileSetupComplete || step >= 3 ? "Nutrition setup" : "Your Compass setup"}
            </h2>
            <p className="text-xs text-muted">
              Step {step} of {STEP_COUNT} · {STEP_LABELS[step]}
            </p>
          </div>
        </header>

        <div
          className="mt-4 h-1 w-full overflow-hidden rounded-full bg-neutral-800"
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={1}
          aria-valuemax={STEP_COUNT}
          aria-valuenow={step}
        >
          <div
            className="h-full bg-accent transition-[width] duration-300"
            style={{ width: (step / STEP_COUNT) * 100 + "%" }}
          />
        </div>

        <form onSubmit={finish} className="mt-4 flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pb-3 pr-1">
            {step === 1 ? (
              <StepProfile data={data} onChange={update} onUnitChange={changeUnitSystem} />
            ) : null}
            {step === 2 ? <StepPreferences data={data} onChange={update} /> : null}
            {step === 3 ? <NutritionGoalStep data={data} onChange={update} /> : null}
            {step === 4 ? (
              <NutritionDetailsStep
                data={data}
                heightCm={heightCm}
                currentWeightKg={currentWeightKg}
                onChange={update}
                onHeightUnitChange={changeHeightUnit}
                onWeightUnitChange={changeWeightUnit}
              />
            ) : null}
            {step === 5 ? (
              isManualTargetMode ? (
                <ManualTargetStep
                  targets={data.targetOverrides ?? data.existingTargets}
                  onCommit={changeTarget}
                />
              ) : (
                <ActivityStep data={data} onChange={update} />
              )
            ) : null}
            {step === 6 ? (
              <NutritionTargetReview
                data={data}
                targets={targetValues}
                targetsValid={manualTargetsValid}
                calculation={calculation.targets}
                calculationError={calculation.error}
                manual={isManualTargetMode}
                onCommit={changeTarget}
              />
            ) : null}

            {error ? (
              <div
                role="alert"
                className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300"
              >
                {error}
              </div>
            ) : null}
          </div>

          <div className="mt-3 flex shrink-0 items-center gap-2 border-t border-border pt-3">
            {step > setupStartsAt ? (
              <button
                type="button"
                onClick={() => goTo((step - 1) as NutritionOnboardingStep)}
                className="inline-flex h-11 items-center justify-center gap-1 rounded-md border border-border bg-neutral-900 px-3 text-xs font-medium text-neutral-100 hover:bg-neutral-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            ) : null}
            {step < STEP_COUNT ? (
              <button
                key="next"
                type="button"
                onClick={() => goTo((step + 1) as NutritionOnboardingStep)}
                disabled={!canContinue}
                className="ml-auto inline-flex h-11 items-center justify-center gap-1 rounded-md bg-accent px-4 text-xs font-semibold text-neutral-900 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                key="finish"
                type="submit"
                disabled={saving || !canContinue}
                className="ml-auto inline-flex h-11 items-center justify-center gap-1 rounded-md bg-accent px-4 text-xs font-semibold text-neutral-900 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {saving ? "Saving…" : "Start today"}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

function StepProfile({
  data,
  onChange,
  onUnitChange,
}: {
  data: NutritionOnboardingData;
  onChange: (patch: Partial<NutritionOnboardingData>) => void;
  onUnitChange: (unitSystem: UnitSystem) => void;
}) {
  return (
    <>
      <SectionHeading icon={UserIcon} title="Your profile" />
      <p className="text-sm text-muted">
        Set up your profile once. You can change these defaults later.
      </p>
      <label className="block">
        <span className="text-sm font-medium text-neutral-200">Display name</span>
        <input
          type="text"
          value={data.displayName}
          onChange={(event) => onChange({ displayName: event.target.value })}
          placeholder="What should we call you?"
          autoFocus
          className="mt-1 h-11 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 focus:border-accent focus:outline-none"
        />
      </label>

      <SectionHeading icon={Ruler} title="Display units" />
      <div className="grid grid-cols-2 gap-2">
        {(["imperial", "metric"] as UnitSystem[]).map((unitSystem) => (
          <button
            key={unitSystem}
            type="button"
            aria-pressed={data.unitSystem === unitSystem}
            onClick={() => onUnitChange(unitSystem)}
            className={
              data.unitSystem === unitSystem
                ? "h-11 rounded-md bg-accent/20 text-sm font-medium text-accent"
                : "h-11 rounded-md border border-border bg-neutral-900 text-sm text-muted hover:text-neutral-200"
            }
          >
            {unitSystem === "imperial" ? "Imperial (lb / ft + in)" : "Metric (kg / cm)"}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">
        Height and weight units can be changed independently during Nutrition setup.
      </p>
    </>
  );
}

function StepPreferences({
  data,
  onChange,
}: {
  data: NutritionOnboardingData;
  onChange: (patch: Partial<NutritionOnboardingData>) => void;
}) {
  const detected = detectTimezone();
  return (
    <>
      <SectionHeading icon={Globe} title="Preferences" />
      <p className="text-sm text-muted">
        Your timezone sets the day for your logs. We detected{" "}
        <span className="text-neutral-200">{detected}</span>.
      </p>
      <label className="block">
        <span className="block text-sm font-medium text-neutral-200">Timezone</span>
        <input
          type="text"
          value={data.timezone}
          onChange={(event) => onChange({ timezone: event.target.value })}
          placeholder="Asia/Manila"
          className="mt-1 h-11 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 focus:border-accent focus:outline-none"
        />
      </label>
      {data.timezone.trim() && !isValidTimezone(data.timezone) ? (
        <p role="alert" className="text-xs text-red-300">
          Enter a valid timezone, such as Asia/Manila.
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => onChange({ timezone: detected })}
        className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-accent hover:underline"
      >
        Use detected timezone
      </button>

      <label className="block">
        <span className="block text-sm font-medium text-neutral-200">Reporting currency</span>
        <select
          value={data.currency}
          onChange={(event) => onChange({ currency: event.target.value })}
          className="mt-1 h-11 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 focus:border-accent focus:outline-none"
        >
          {REPORTING_CURRENCY_OPTIONS.map((currency) => (
            <option key={currency} value={currency}>
              {currency}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

function NutritionGoalStep({
  data,
  onChange,
}: {
  data: NutritionOnboardingData;
  onChange: (patch: Partial<NutritionOnboardingData>) => void;
}) {
  const approaches = data.nutritionGoal
    ? getNutritionApproaches(data.nutritionGoal)
    : [];
  return (
    <>
      <SectionHeading icon={Target} title="What do you want to work toward?" />
      <p className="text-sm text-muted">
        Choose a goal and calorie approach. You can adjust your targets later.
      </p>
      <ChoiceList
        label="Nutrition goal"
        options={NUTRITION_GOALS}
        selectedValue={data.nutritionGoal}
        onSelect={(nutritionGoal) => onChange({ nutritionGoal, nutritionApproach: null })}
      />

      {data.nutritionGoal ? (
        <section className="space-y-2 pt-1">
          <h4 className="text-sm font-medium text-neutral-200">Calorie approach</h4>
          <ChoiceList
            label="Calorie approach"
            options={approaches}
            selectedValue={data.nutritionApproach}
            onSelect={(nutritionApproach) => onChange({ nutritionApproach })}
          />
        </section>
      ) : null}
    </>
  );
}

function ChoiceList<T extends string>({
  label,
  options,
  selectedValue,
  onSelect,
}: {
  label: string;
  options: readonly { value: T; label: string; description: string }[];
  selectedValue: T | null;
  onSelect: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="overflow-hidden rounded-lg border border-border divide-y divide-border"
    >
      {options.map((option) => {
        const selected = selectedValue === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(option.value)}
            className={
              selected
                ? "flex min-h-[60px] w-full items-start gap-3 bg-neutral-900 px-3 py-2.5 text-left"
                : "flex min-h-[60px] w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-neutral-900/60"
            }
          >
            <span
              aria-hidden="true"
              className={
                selected
                  ? "mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full border border-accent"
                  : "mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full border border-neutral-500"
              }
            >
              {selected ? <span className="h-2 w-2 rounded-full bg-accent" /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-neutral-100">
                {option.label}
              </span>
              <span className="mt-0.5 block text-[13px] leading-5 text-muted">
                {option.description}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function NutritionDetailsStep({
  data,
  heightCm,
  currentWeightKg,
  onChange,
  onHeightUnitChange,
  onWeightUnitChange,
}: {
  data: NutritionOnboardingData;
  heightCm: number;
  currentWeightKg: number;
  onChange: (patch: Partial<NutritionOnboardingData>) => void;
  onHeightUnitChange: (unit: NutritionHeightUnit) => void;
  onWeightUnitChange: (unit: NutritionWeightUnit) => void;
}) {
  const parsedAge = Number(data.ageYears);
  const hasAge = data.ageYears.trim() !== "" && Number.isInteger(parsedAge) && parsedAge >= 1;
  const ageProvided = data.ageYears.trim().length > 0;
  const isManual = hasAge && parsedAge < 19;
  const heightProvided =
    data.heightUnit === "cm"
      ? data.heightCmInput.trim().length > 0
      : data.heightFeetInput.trim().length > 0 || data.heightInchesInput.trim().length > 0;
  const weightProvided = data.weightInput.trim().length > 0;
  const validHeight = isPlausibleHeightCm(heightCm);
  const validWeight = isPlausibleWeightKg(currentWeightKg);

  return (
    <>
      <SectionHeading icon={UserIcon} title="Your details" />
      <p className="text-sm text-muted">
        These details estimate your starting target. You can update your targets later.
      </p>
      <NumberField
        label="Age"
        value={data.ageYears}
        unit="years"
        min={1}
        max={120}
        step={1}
        onChange={(ageYears) => onChange({ ageYears })}
      />
      {ageProvided && (!hasAge || parsedAge > 120) ? (
        <p role="alert" className="text-xs text-red-300">
          Enter a whole age from 1 to 120 years.
        </p>
      ) : null}

      {isManual ? (
        <p className="rounded-md border border-border bg-neutral-900 px-3 py-2 text-xs text-muted">
          Mifflin–St Jeor estimates are available from age 19. You can enter the targets you already use instead.
        </p>
      ) : hasAge && parsedAge >= 19 ? (
        <>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-neutral-200">
              Sex used by the energy equation
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {([
                ["female", "Female"],
                ["male", "Male"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={data.sexForEquation === value}
                  onClick={() => onChange({ sexForEquation: value })}
                  className={
                    data.sexForEquation === value
                      ? "h-11 rounded-md bg-accent/20 text-sm font-medium text-accent"
                      : "h-11 rounded-md border border-border bg-neutral-900 text-sm text-neutral-100 hover:bg-neutral-800"
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            {!data.sexForEquation ? (
              <p className="text-xs text-muted">Choose the equation input that best fits you.</p>
            ) : null}
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-neutral-200">Height</legend>
              <div className="grid grid-cols-2 gap-1 rounded-md border border-border bg-neutral-900 p-1" role="group" aria-label="Height units">
                {([
                  ["cm", "cm"],
                  ["ft_in", "ft + in"],
                ] as const).map(([unit, label]) => (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={data.heightUnit === unit}
                    onClick={() => onHeightUnitChange(unit)}
                    className={
                      data.heightUnit === unit
                        ? "h-11 rounded bg-accent/20 text-sm font-semibold text-accent"
                        : "h-11 rounded text-sm text-muted hover:text-neutral-100"
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              {data.heightUnit === "cm" ? (
                <NumberField
                  label="Height"
                  value={data.heightCmInput}
                  unit="cm"
                  min={MIN_HEIGHT_CM}
                  max={MAX_HEIGHT_CM}
                  step={0.1}
                  hideLabel
                  onChange={(heightCmInput) => onChange({ heightCmInput })}
                />
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <NumberField
                    label="Feet"
                    value={data.heightFeetInput}
                    unit="ft"
                    min={3}
                    max={8}
                    step={1}
                    onChange={(heightFeetInput) => onChange({ heightFeetInput })}
                  />
                  <NumberField
                    label="Inches"
                    value={data.heightInchesInput}
                    unit="in"
                    min={0}
                    max={11}
                    step={0.1}
                    onChange={(heightInchesInput) => onChange({ heightInchesInput })}
                  />
                </div>
              )}
              {heightProvided && !validHeight ? (
                <p role="alert" className="text-xs text-red-300">
                  Enter a height between 90 and 250 cm.
                </p>
              ) : null}
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-neutral-200">Current weight</legend>
              <div className="grid grid-cols-2 gap-1 rounded-md border border-border bg-neutral-900 p-1" role="group" aria-label="Weight units">
                {([
                  ["kg", "kg"],
                  ["lb", "lb"],
                ] as const).map(([unit, label]) => (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={data.weightUnit === unit}
                    onClick={() => onWeightUnitChange(unit)}
                    className={
                      data.weightUnit === unit
                        ? "h-11 rounded bg-accent/20 text-sm font-semibold text-accent"
                        : "h-11 rounded text-sm text-muted hover:text-neutral-100"
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              <NumberField
                label="Current weight"
                value={data.weightInput}
                unit={data.weightUnit}
                min={data.weightUnit === "kg" ? MIN_WEIGHT_KG : Math.round(MIN_WEIGHT_KG / 0.45359237)}
                max={data.weightUnit === "kg" ? MAX_WEIGHT_KG : Math.round(MAX_WEIGHT_KG / 0.45359237)}
                step={0.1}
                hideLabel
                onChange={(weightInput) => onChange({ weightInput })}
              />
              {weightProvided && !validWeight ? (
                <p role="alert" className="text-xs text-red-300">
                  Enter a weight between 25 and 350 kg.
                </p>
              ) : null}
            </fieldset>
          </div>
        </>
      ) : (
        <p className="text-xs text-muted">Enter your age to continue.</p>
      )}
    </>
  );
}

function ActivityStep({
  data,
  onChange,
}: {
  data: NutritionOnboardingData;
  onChange: (patch: Partial<NutritionOnboardingData>) => void;
}) {
  return (
    <>
      <SectionHeading icon={Activity} title="What does a usual week look like?" />
      <p className="text-sm text-muted">
        Choose a typical week. This sets the activity factor in your estimate; no daily logging needed.
      </p>
      <ChoiceList
        label="Typical activity level"
        options={ACTIVITY_CHOICES}
        selectedValue={data.activityLevel}
        onSelect={(activityLevel) => onChange({ activityLevel })}
      />
    </>
  );
}

function ManualTargetStep({
  targets,
  onCommit,
}: {
  targets: NutritionMacroTargets;
  onCommit: (field: keyof NutritionMacroTargets, value: number) => void;
}) {
  return (
    <>
      <SectionHeading icon={Target} title="Your daily targets" />
      <p className="text-sm text-muted">
        Automatic targets use Mifflin–St Jeor from age 19. Enter the targets you already use to finish setup.
      </p>
      <TargetFields targets={targets} onCommit={onCommit} />
    </>
  );
}

function NutritionTargetReview({
  data,
  targets,
  targetsValid,
  calculation,
  calculationError,
  manual,
  onCommit,
}: {
  data: NutritionOnboardingData;
  targets: NutritionMacroTargets | null;
  targetsValid: boolean;
  calculation: NutritionTargetValues | null;
  calculationError: string | null;
  manual: boolean;
  onCommit: (field: keyof NutritionMacroTargets, value: number) => void;
}) {
  const goalLabel = displayGoal(data.nutritionGoal);
  const approachLabel = displayApproach(data.nutritionGoal, data.nutritionApproach);
  const adjustment = calculation?.calorieAdjustmentPercent ?? 0;
  const adjustmentDescription =
    adjustment < 0
      ? `${Math.abs(adjustment)}% deficit`
      : adjustment > 0
        ? `${adjustment}% surplus`
        : "maintenance";

  return (
    <>
      <SectionHeading icon={CheckCircle2} title="Your daily targets" />
      <div className="flex flex-wrap items-baseline gap-2 text-sm">
        <span className="font-medium text-neutral-100">{goalLabel}</span>
        <span className="text-muted">·</span>
        <span className="text-muted">{approachLabel}</span>
      </div>
      {manual ? (
        <p className="text-sm text-muted">
          These are the targets you entered. You can adjust them in Settings later.
        </p>
      ) : calculation ? (
        <div className="space-y-3 rounded-md bg-neutral-900/70 px-3 py-3">
          <ul className="grid gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
            <SummaryRow
              label="Resting estimate"
              value={`${calculation.bmrCaloriesKcal.toLocaleString()} kcal/day`}
            />
            <SummaryRow
              label="Activity factor"
              value={`${ACTIVITY_CHOICES.find((choice) => choice.value === data.activityLevel)?.label} · ×${calculation.activityFactor}`}
            />
            <SummaryRow
              label="Estimated maintenance"
              value={`${calculation.maintenanceCaloriesKcal.toLocaleString()} kcal/day`}
            />
            <SummaryRow label="Goal adjustment" value={adjustmentDescription} />
          </ul>
          <p className="text-sm leading-5 text-muted">
            Mifflin–St Jeor uses age {data.ageYears}, {data.sexForEquation}, height {heightDescription(data)},
            and weight {weightDescription(data)}. Daily calories and all macros are editable below.
          </p>
        </div>
      ) : (
        <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {calculationError ?? "Complete the previous steps to calculate your targets."}
        </div>
      )}
      {targets ? <TargetFields targets={targets} onCommit={onCommit} /> : null}
      {targets && !targetsValid ? (
        <p role="alert" className="text-sm text-red-300">
          Enter a value greater than zero for each daily target to start today.
        </p>
      ) : null}
    </>
  );
}

function TargetFields({
  targets,
  onCommit,
}: {
  targets: NutritionMacroTargets;
  onCommit: (field: keyof NutritionMacroTargets, value: number) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <TargetInput
        id="nutrition-target-calories"
        label="Daily calories"
        value={targets.calorieTargetKcal}
        onCommit={(value) => onCommit("calorieTargetKcal", value)}
        unit="kcal / day"
        min={0}
        max={20_000}
        step={1}
      />
      <TargetInput
        id="nutrition-target-protein"
        label="Daily protein"
        value={targets.proteinTargetG}
        onCommit={(value) => onCommit("proteinTargetG", value)}
        unit="g / day"
        min={1}
        max={500}
        step={1}
      />
      <TargetInput
        id="nutrition-target-carbs"
        label="Daily carbohydrates"
        value={targets.carbTargetG}
        onCommit={(value) => onCommit("carbTargetG", value)}
        unit="g / day"
        min={1}
        max={1000}
        step={1}
      />
      <TargetInput
        id="nutrition-target-fat"
        label="Daily fat"
        value={targets.fatTargetG}
        onCommit={(value) => onCommit("fatTargetG", value)}
        unit="g / day"
        min={1}
        max={500}
        step={1}
      />
    </div>
  );
}

function NumberField({
  label,
  value,
  unit,
  min,
  max,
  step,
  hideLabel = false,
  onChange,
}: {
  label: string;
  value: string;
  unit: string;
  min: number;
  max?: number;
  step: number;
  hideLabel?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      {!hideLabel ? (
        <span className="block text-sm font-medium text-neutral-200">{label}</span>
      ) : null}
      <div className={hideLabel ? "flex items-center gap-2" : "mt-1 flex items-center gap-2"}>
        <input
          type="number"
          inputMode="decimal"
          value={value}
          aria-label={hideLabel ? `${label} ${unit}` : undefined}
          min={min}
          max={max}
          step={step}
          onChange={(event) => onChange(event.target.value)}
          className="h-11 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 outline-none focus:border-accent"
        />
        <span className="text-xs text-muted whitespace-nowrap">{unit}</span>
      </div>
    </label>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <li className="flex justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className="text-neutral-100">{value}</span>
    </li>
  );
}

function SectionHeading({
  icon: Icon,
  title,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
}) {
  return (
    <h3 className="flex items-center gap-2 pt-1 text-base font-medium text-neutral-100">
      <Icon className="h-4 w-4 text-muted" />
      {title}
    </h3>
  );
}
