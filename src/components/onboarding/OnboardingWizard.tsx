"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { serverTimestamp, setDoc, type PartialWithFieldValue } from "firebase/firestore";
import { useRouter } from "next/navigation";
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
  Wallet,
} from "lucide-react";

import { detectTimezone } from "@/components/settings/TimezoneSelect";
import TargetInput from "@/components/settings/TargetInput";
import { REPORTING_CURRENCY_OPTIONS } from "@/lib/money/currency";
import {
  calculateNutritionTargets,
  getNutritionApproaches,
  NUTRITION_GOALS,
  type NutritionActivityLevel,
  type NutritionApproach,
  type NutritionGoal,
  type NutritionMacroTargets,
  type NutritionTargetProfile,
  type NutritionTargetValues,
  type NutritionSexForEquation,
} from "@/lib/nutrition/targets";
import { useAuth } from "@/lib/auth/useAuth";
import { useUserData } from "@/lib/data/UserDataProvider";
import { profilePath } from "@/lib/db/paths";
import type { Profile, UnitSystem } from "@/lib/db/types";
import { displayToKg, kgToDisplay, weightUnitLabel } from "@/lib/workout/units";
import { computeLocalDate } from "@/lib/workout/scheduling";
import { useBodyScrollLock } from "@/lib/ui/useBodyScrollLock";

type Step = 1 | 2 | 3 | 4 | 5 | 6;
const STEP_COUNT = 6;
const INCHES_PER_CM = 1 / 2.54;
const DIALOG_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface WizardData {
  displayName: string;
  unitSystem: UnitSystem;
  timezone: string;
  currency: string;
  nutritionGoal: NutritionGoal | null;
  nutritionApproach: NutritionApproach | null;
  ageYears: string;
  sexForEquation: NutritionSexForEquation | null;
  heightDisplay: string;
  weightDisplay: string;
  activityLevel: NutritionActivityLevel | null;
  existingTargets: NutritionMacroTargets;
  targetOverrides: NutritionMacroTargets | null;
}

const ACTIVITY_CHOICES: {
  value: NutritionActivityLevel;
  label: string;
  description: string;
}[] = [
  {
    value: "sedentary",
    label: "Mostly sitting",
    description: "A mostly seated week with little walking or formal exercise.",
  },
  {
    value: "low_active",
    label: "Lightly active",
    description: "Some walking and a few active periods or workouts each week.",
  },
  {
    value: "active",
    label: "Active",
    description: "Regular workouts or a typical week spent moving around often.",
  },
  {
    value: "very_active",
    label: "Very active",
    description: "Physically active work or frequent demanding training most days.",
  },
];

function numberText(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return "";
  const factor = 10 ** decimals;
  return String(Math.round(value * factor) / factor);
}

function heightToDisplay(heightCm: number, unitSystem: UnitSystem): string {
  return numberText(unitSystem === "imperial" ? heightCm * INCHES_PER_CM : heightCm);
}

function displayToHeightCm(height: number, unitSystem: UnitSystem): number {
  return unitSystem === "imperial" ? height / INCHES_PER_CM : height;
}

function savedTargets(profile: Profile): NutritionMacroTargets {
  return {
    calorieTargetKcal: profile.calorieTargetKcal ?? 0,
    proteinTargetG: profile.proteinTargetG ?? 0,
    carbTargetG: profile.carbTargetG ?? 0,
    fatTargetG: profile.fatTargetG ?? 0,
  };
}

function createInitialData(
  profile: Profile,
  userDisplayName: string | undefined,
  userEmail: string | undefined,
): WizardData {
  const targetProfile = profile.nutritionTargetProfile;
  const unitSystem = profile.unitSystem ?? "imperial";
  return {
    displayName:
      profile.displayName?.trim() ||
      userDisplayName ||
      userEmail?.split("@")[0] ||
      "",
    unitSystem,
    timezone: profile.timezone || detectTimezone(),
    currency: profile.currency ?? "PHP",
    nutritionGoal: targetProfile?.goal ?? null,
    nutritionApproach: targetProfile?.approach ?? null,
    ageYears: targetProfile ? String(targetProfile.ageYears) : "",
    sexForEquation: targetProfile?.sexForEquation ?? null,
    heightDisplay:
      targetProfile?.heightCm !== undefined
        ? heightToDisplay(targetProfile.heightCm, unitSystem)
        : "",
    weightDisplay:
      targetProfile?.currentWeightKg !== undefined
        ? numberText(kgToDisplay(targetProfile.currentWeightKg, unitSystem))
        : "",
    activityLevel: targetProfile?.activityLevel ?? null,
    existingTargets: savedTargets(profile),
    targetOverrides: null,
  };
}

function targetsAreValid(targets: NutritionMacroTargets | null): boolean {
  if (!targets) return false;
  return Object.values(targets).every(
    (value) => Number.isFinite(value) && value > 0,
  );
}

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

function isValidTimezone(timezone: string): boolean {
  if (!timezone.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format();
    return true;
  } catch {
    return false;
  }
}

export default function OnboardingWizard() {
  const { user } = useAuth();
  const { profile, profileLoaded } = useUserData();
  const router = useRouter();

  const [step, setStep] = useState<Step>(1);
  const [data, setData] = useState<WizardData>({
    displayName: "",
    unitSystem: "imperial",
    timezone: "UTC",
    currency: "PHP",
    nutritionGoal: null,
    nutritionApproach: null,
    ageYears: "",
    sexForEquation: null,
    heightDisplay: "",
    weightDisplay: "",
    activityLevel: null,
    existingTargets: {
      calorieTargetKcal: 0,
      proteinTargetG: 0,
      carbTargetG: 0,
      fatTargetG: 0,
    },
    targetOverrides: null,
  });
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initializedUser = useRef<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!profileLoaded || !user || !profile || initializedUser.current === user.uid) {
      return;
    }
    initializedUser.current = user.uid;
    setData(createInitialData(profile, user.displayName ?? undefined, user.email ?? undefined));
    setStep(profile.onboarded === true ? 3 : 1);
  }, [profile, profileLoaded, user]);

  const profileSetupComplete = profile?.onboarded === true;
  const nutritionSetupComplete = profile?.nutritionSetupComplete === true;
  const flowComplete =
    completed ||
    (profileSetupComplete && nutritionSetupComplete && !saving && !error);
  const initialized = Boolean(user && initializedUser.current === user.uid);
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

  const ageYears = Number(data.ageYears);
  const hasAge = data.ageYears.trim() !== "" && Number.isInteger(ageYears) && ageYears >= 1;
  const isManualTargetMode = hasAge && ageYears < 19;
  const isAdultTargetMode = hasAge && ageYears >= 19;
  const heightCm = displayToHeightCm(Number(data.heightDisplay), data.unitSystem);
  const currentWeightKg = displayToKg(Number(data.weightDisplay), data.unitSystem);
  const hasAutomaticInputs =
    isAdultTargetMode &&
    data.sexForEquation !== null &&
    Number.isFinite(heightCm) &&
    heightCm > 0 &&
    Number.isFinite(currentWeightKg) &&
    currentWeightKg > 0 &&
    data.activityLevel !== null &&
    data.nutritionGoal !== null &&
    data.nutritionApproach !== null;

  const calculation = useMemo(() => {
    if (
      !hasAutomaticInputs ||
      !data.sexForEquation ||
      !data.activityLevel ||
      !data.nutritionGoal ||
      !data.nutritionApproach
    ) {
      return { targets: null as NutritionTargetValues | null, error: null as string | null };
    }
    try {
      return {
        targets: calculateNutritionTargets({
          ageYears,
          sexForEquation: data.sexForEquation,
          heightCm,
          currentWeightKg,
          activityLevel: data.activityLevel,
          goal: data.nutritionGoal,
          approach: data.nutritionApproach,
        }),
        error: null,
      };
    } catch (calculationError) {
      return {
        targets: null,
        error:
          calculationError instanceof Error
            ? calculationError.message
            : "Could not calculate targets from these details.",
      };
    }
  }, [
    ageYears,
    currentWeightKg,
    data.activityLevel,
    data.nutritionApproach,
    data.nutritionGoal,
    data.sexForEquation,
    hasAutomaticInputs,
    heightCm,
  ]);

  const targetValues =
    data.targetOverrides ??
    (isManualTargetMode ? data.existingTargets : calculation.targets);
  const setupStartsAt: Step = profileSetupComplete ? 3 : 1;

  const update = (patch: Partial<WizardData>) => {
    const calculationFields: (keyof WizardData)[] = [
      "nutritionGoal",
      "nutritionApproach",
      "ageYears",
      "sexForEquation",
      "heightDisplay",
      "weightDisplay",
      "activityLevel",
    ];
    const recalculatesTargets = Object.keys(patch).some((key) =>
      calculationFields.includes(key as keyof WizardData),
    );
    setError(null);
    setData((current) => ({
      ...current,
      ...patch,
      ...(recalculatesTargets ? { targetOverrides: null } : {}),
    }));
  };

  const changeUnitSystem = (unitSystem: UnitSystem) => {
    if (unitSystem === data.unitSystem) return;
    const weightKg =
      data.weightDisplay.trim() === ""
        ? null
        : displayToKg(Number(data.weightDisplay), data.unitSystem);
    const heightInCm =
      data.heightDisplay.trim() === ""
        ? null
        : displayToHeightCm(Number(data.heightDisplay), data.unitSystem);
    setData((current) => ({
      ...current,
      unitSystem,
      weightDisplay:
        weightKg === null ? "" : numberText(kgToDisplay(weightKg, unitSystem)),
      heightDisplay:
        heightInCm === null ? "" : heightToDisplay(heightInCm, unitSystem),
      targetOverrides: null,
    }));
  };

  const changeTarget = (field: keyof NutritionMacroTargets, value: number) => {
    setData((current) => {
      const startingValues =
        current.targetOverrides ??
        (isManualTargetMode ? current.existingTargets : calculation.targets);
      if (!startingValues) return current;
      return {
        ...current,
        targetOverrides: { ...startingValues, [field]: value },
      };
    });
  };

  const manualTargetsValid = targetsAreValid(targetValues);
  const canContinue = (() => {
    switch (step) {
      case 1:
        return true;
      case 2:
        return isValidTimezone(data.timezone) && data.currency.trim().length > 0;
      case 3:
        return Boolean(data.nutritionGoal && data.nutritionApproach);
      case 4:
        return (
          hasAge &&
          ageYears <= 120 &&
          (isManualTargetMode ||
            (isAdultTargetMode &&
              Boolean(data.sexForEquation) &&
              Number.isFinite(heightCm) &&
              heightCm > 0 &&
              Number.isFinite(currentWeightKg) &&
              currentWeightKg > 0))
        );
      case 5:
        return isManualTargetMode ? manualTargetsValid : Boolean(data.activityLevel);
      case 6:
        return manualTargetsValid && (!isAdultTargetMode || calculation.error === null);
    }
  })();

  const goTo = (next: Step) => {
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
          method: "nasem_eer_2023",
          goal: data.nutritionGoal,
          approach: data.nutritionApproach,
          ageYears,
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
      await setDoc(profilePath(activeUser.uid), payload, { merge: true });
      setCompleted(true);
      router.replace("/nutrition");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save your profile.");
    } finally {
      setSaving(false);
    }
  };

  if (!profileLoaded || !user || !profile || !initialized || flowComplete) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        tabIndex={-1}
        onKeyDown={trapDialogFocus}
        className="relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-panel p-6 shadow-2xl"
      >
        <header className="flex items-center gap-3 border-b border-border pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <h2 id="onboarding-title" className="text-base font-semibold text-neutral-100">
              {profileSetupComplete ? "Nutrition setup" : "Welcome to Compass"}
            </h2>
            <p className="text-xs text-muted">Step {step} of {STEP_COUNT}</p>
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

        <form onSubmit={finish} className="mt-5 space-y-4">
          {step === 1 ? (
            <StepProfile data={data} onChange={update} onUnitChange={changeUnitSystem} />
          ) : null}
          {step === 2 ? <StepPreferences data={data} onChange={update} /> : null}
          {step === 3 ? <NutritionGoalStep data={data} onChange={update} /> : null}
          {step === 4 ? <NutritionDetailsStep data={data} onChange={update} /> : null}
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
              calculation={calculation.targets}
              calculationError={calculation.error}
              manual={isManualTargetMode}
              onCommit={changeTarget}
            />
          ) : null}

          {error ? (
            <div
              role="alert"
              className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300"
            >
              {error}
            </div>
          ) : null}

          <div className="flex items-center gap-2 pt-2">
            {step > setupStartsAt ? (
              <button
                type="button"
                onClick={() => goTo((step - 1) as Step)}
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
                onClick={() => goTo((step + 1) as Step)}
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
  data: WizardData;
  onChange: (patch: Partial<WizardData>) => void;
  onUnitChange: (unitSystem: UnitSystem) => void;
}) {
  return (
    <>
      <SectionHeading icon={UserIcon} title="Your profile" />
      <label className="block">
        <span className="text-[11px] uppercase tracking-wide text-muted">Display name</span>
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
            {unitSystem === "imperial" ? "Imperial (lb / in)" : "Metric (kg / cm)"}
          </button>
        ))}
      </div>
    </>
  );
}

function StepPreferences({
  data,
  onChange,
}: {
  data: WizardData;
  onChange: (patch: Partial<WizardData>) => void;
}) {
  const detected = detectTimezone();
  return (
    <>
      <SectionHeading icon={Globe} title="Preferences" />
      <p className="text-xs text-muted">
        Your timezone determines which day your logs belong to. We detected{" "}
        <span className="text-neutral-200">{detected}</span>.
      </p>
      <label className="block">
        <span className="block text-[11px] uppercase tracking-wide text-muted">Timezone</span>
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
        className="text-xs font-medium text-accent hover:underline"
      >
        Use detected timezone
      </button>

      <SectionHeading icon={Wallet} title="Reporting currency" />
      <label className="block">
        <span className="sr-only">Reporting currency</span>
        <select
          value={data.currency}
          onChange={(event) => onChange({ currency: event.target.value })}
          className="h-11 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 focus:border-accent focus:outline-none"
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
  data: WizardData;
  onChange: (patch: Partial<WizardData>) => void;
}) {
  const approaches = data.nutritionGoal
    ? getNutritionApproaches(data.nutritionGoal)
    : [];
  return (
    <>
      <SectionHeading icon={Target} title="Your nutrition goal" />
      <p className="text-xs text-muted">Choose what you want your daily targets to support.</p>
      <div className="space-y-2" role="group" aria-label="Nutrition goal">
        {NUTRITION_GOALS.map((goal) => (
          <button
            key={goal.value}
            type="button"
            aria-pressed={data.nutritionGoal === goal.value}
            onClick={() => onChange({ nutritionGoal: goal.value, nutritionApproach: null })}
            className={
              data.nutritionGoal === goal.value
                ? "w-full rounded-lg border border-accent bg-accent/10 p-3 text-left"
                : "w-full rounded-lg border border-border bg-neutral-900 p-3 text-left hover:bg-neutral-800"
            }
          >
            <span className="block text-sm font-medium text-neutral-100">{goal.label}</span>
            <span className="mt-1 block text-xs text-muted">{goal.description}</span>
          </button>
        ))}
      </div>

      {data.nutritionGoal ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-neutral-200">Choose your approach</legend>
          {approaches.map((approach) => (
            <button
              key={approach.value}
              type="button"
              aria-pressed={data.nutritionApproach === approach.value}
              onClick={() => onChange({ nutritionApproach: approach.value })}
              className={
                data.nutritionApproach === approach.value
                  ? "w-full rounded-lg border border-accent bg-accent/10 p-3 text-left"
                  : "w-full rounded-lg border border-border bg-neutral-900 p-3 text-left hover:bg-neutral-800"
              }
            >
              <span className="block text-sm font-medium text-neutral-100">{approach.label}</span>
              <span className="mt-1 block text-xs text-muted">{approach.description}</span>
            </button>
          ))}
        </fieldset>
      ) : null}
    </>
  );
}

function NutritionDetailsStep({
  data,
  onChange,
}: {
  data: WizardData;
  onChange: (patch: Partial<WizardData>) => void;
}) {
  const parsedAge = Number(data.ageYears);
  const hasAge = data.ageYears.trim() !== "" && Number.isInteger(parsedAge) && parsedAge >= 1;
  const isManual = hasAge && parsedAge < 19;
  const heightUnit = data.unitSystem === "imperial" ? "in" : "cm";
  const weightUnit = weightUnitLabel(data.unitSystem);

  return (
    <>
      <SectionHeading icon={UserIcon} title="About you" />
      <p className="text-xs text-muted">
        These details help estimate a starting calorie target. They stay private to your Compass profile.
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

      {isManual ? (
        <p className="rounded-md border border-border bg-neutral-900 px-3 py-2 text-xs text-muted">
          Automatic targets use adult equations from age 19. You will enter the targets you already use in the next step.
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
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="Height"
              value={data.heightDisplay}
              unit={heightUnit}
              min={1}
              step={0.1}
              onChange={(heightDisplay) => onChange({ heightDisplay })}
            />
            <NumberField
              label="Current weight"
              value={data.weightDisplay}
              unit={weightUnit}
              min={1}
              step={0.1}
              onChange={(weightDisplay) => onChange({ weightDisplay })}
            />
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
  data: WizardData;
  onChange: (patch: Partial<WizardData>) => void;
}) {
  return (
    <>
      <SectionHeading icon={Activity} title="Your typical week" />
      <p className="text-xs text-muted">
        Include your regular workouts and the movement in your usual daily routine.
      </p>
      <div className="space-y-2" role="group" aria-label="Typical activity level">
        {ACTIVITY_CHOICES.map((choice) => (
          <button
            key={choice.value}
            type="button"
            aria-pressed={data.activityLevel === choice.value}
            onClick={() => onChange({ activityLevel: choice.value })}
            className={
              data.activityLevel === choice.value
                ? "w-full rounded-lg border border-accent bg-accent/10 p-3 text-left"
                : "w-full rounded-lg border border-border bg-neutral-900 p-3 text-left hover:bg-neutral-800"
            }
          >
            <span className="block text-sm font-medium text-neutral-100">{choice.label}</span>
            <span className="mt-1 block text-xs text-muted">{choice.description}</span>
          </button>
        ))}
      </div>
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
      <p className="text-xs text-muted">
        Automatic targets use adult equations from age 19. Enter the targets you already use to finish setup.
      </p>
      <TargetFields targets={targets} onCommit={onCommit} />
    </>
  );
}

function NutritionTargetReview({
  data,
  targets,
  calculation,
  calculationError,
  manual,
  onCommit,
}: {
  data: WizardData;
  targets: NutritionMacroTargets | NutritionTargetValues | null;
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
      ? Math.abs(adjustment) + "% calorie deficit"
      : adjustment > 0
        ? adjustment + "% calorie surplus"
        : "maintenance calories";

  return (
    <>
      <SectionHeading icon={CheckCircle2} title="Your daily targets" />
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-md border border-border bg-neutral-900 px-2 py-1 text-neutral-200">
          {goalLabel}
        </span>
        <span className="rounded-md border border-border bg-neutral-900 px-2 py-1 text-neutral-200">
          {approachLabel}
        </span>
      </div>
      {manual ? (
        <p className="text-xs text-muted">
          These are the targets you entered. You can adjust them in Settings later.
        </p>
      ) : calculation ? (
        <div className="space-y-2 rounded-md border border-border bg-neutral-900/60 px-3 py-2 text-xs text-muted">
          <p>
            Estimated maintenance: {calculation.maintenanceCaloriesKcal.toLocaleString()} kcal/day.
            Applying {adjustmentDescription} gives this starting calorie target. You can edit any value before saving.
          </p>
          <p>
            Estimate inputs: age {data.ageYears} years, equation sex {data.sexForEquation},
            height {data.heightDisplay} {data.unitSystem === "imperial" ? "in" : "cm"},
            weight {data.weightDisplay} {weightUnitLabel(data.unitSystem)}, typical activity{" "}
            {ACTIVITY_CHOICES.find((choice) => choice.value === data.activityLevel)?.label.toLowerCase()}.
          </p>
        </div>
      ) : (
        <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {calculationError ?? "Complete the previous steps to calculate your targets."}
        </div>
      )}
      {targets ? <TargetFields targets={targets} onCommit={onCommit} /> : null}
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
        step={10}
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
  onChange,
}: {
  label: string;
  value: string;
  unit: string;
  min: number;
  max?: number;
  step: number;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-neutral-200">{label}</span>
      <div className="mt-1 flex items-center gap-2">
        <input
          type="number"
          inputMode="decimal"
          value={value}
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
    <h3 className="flex items-center gap-2 pt-1 text-sm font-medium text-neutral-100">
      <Icon className="h-4 w-4 text-accent" />
      {title}
    </h3>
  );
}
