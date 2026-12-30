"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { serverTimestamp, setDoc, type PartialWithFieldValue } from "firebase/firestore";
import { usePathname, useRouter } from "next/navigation";

import {
  ActivityStep,
  DetailsStep,
  GoalStep,
  ManualTargetsStep,
  PreferencesStep,
  ProfileStep,
  ReviewStep,
} from "@/components/onboarding/SetupSteps";
import {
  useNutritionOnboardingState,
  type NutritionOnboardingData,
  type NutritionOnboardingStep,
} from "@/components/onboarding/useNutritionOnboardingState";
import { InlineError } from "@/components/ui/Card";
import { useAuth } from "@/lib/auth/useAuth";
import { useUserData } from "@/lib/data/UserDataProvider";
import { profilePath } from "@/lib/db/paths";
import type { Profile } from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import type { NutritionTargetProfile } from "@/lib/nutrition/targets";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useBodyScrollLock } from "@/lib/ui/useBodyScrollLock";
import { useKeyboardInset } from "@/lib/ui/useKeyboardInset";

const STEP_COUNT = 6;
const DIALOG_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * First-time setup, over the whole app: name and units, place, then nutrition
 * targets. People who already have a profile see only the nutrition part, when
 * they open Nutrition, and can leave it for later.
 */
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
  const keyboardInset = useKeyboardInset(shouldShow);

  // Each step is read from its question, by screen readers too.
  useEffect(() => {
    if (shouldShow) {
      dialogRef.current?.querySelector<HTMLElement>("[data-step-heading]")?.focus();
    }
  }, [shouldShow, step]);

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
        calorieTargetKcal: targetValues.calorieTargetKcal,
        proteinTargetG: targetValues.proteinTargetG,
        carbTargetG: targetValues.carbTargetG,
        fatTargetG: targetValues.fatTargetG,
        updatedAt: serverTimestamp(),
      };
      const write = setDoc(profilePath(activeUser.uid), payload, { merge: true });
      write.catch((cause) => console.error("Saving the setup failed", cause));
      // Offline it is kept on the device and sent later.
      await waitForWriteAcknowledgement(write);
      setCompleted(true);
      // A day is only ever started on Today, so that is where a new account goes.
      router.replace(profileSetupComplete ? "/nutrition" : "/today");
    } catch {
      setError("Couldn't save your setup. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!shouldShow) return null;

  return (
    <div
      style={{ "--keyboard": `${keyboardInset}px` } as CSSProperties}
      className="fixed inset-x-0 bottom-[var(--keyboard)] top-0 z-50 flex justify-center bg-[#0b0b0c] md:items-center md:bg-black/70 md:p-5"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        tabIndex={-1}
        onKeyDown={trapDialogFocus}
        className="flex h-full w-full flex-col bg-[#1b1b1e] pt-[env(safe-area-inset-top)] outline-none md:h-auto md:max-h-full md:max-w-xl md:overflow-hidden md:rounded-2xl md:pt-0"
      >
        <header className="shrink-0 px-4 pb-3 pt-4 sm:px-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="onboarding-title" className="font-semibold text-white">
              {profileSetupComplete || step >= 3 ? "Nutrition setup" : "Your Compass setup"}
            </h2>
            <p className="text-sm tabular-nums text-neutral-400">
              Step {step} of {STEP_COUNT}
            </p>
          </div>
          <div
            className="mt-3 flex gap-1.5"
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={1}
            aria-valuemax={STEP_COUNT}
            aria-valuenow={step}
          >
            {Array.from({ length: STEP_COUNT }, (_, index) => (
              <span
                key={index}
                className={`h-1.5 flex-1 rounded-full ${index < step ? "bg-accent" : "bg-white/15"}`}
              />
            ))}
          </div>
        </header>

        <form onSubmit={finish} noValidate className="flex min-h-0 flex-1 flex-col">
          {/* A new key per step, so each one opens at its top. */}
          <div key={step} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 pb-6 pt-3 sm:px-6">
            {step === 1 ? (
              <ProfileStep data={data} onChange={update} onUnitChange={changeUnitSystem} />
            ) : null}
            {step === 2 ? <PreferencesStep data={data} onChange={update} /> : null}
            {step === 3 ? <GoalStep data={data} onChange={update} /> : null}
            {step === 4 ? (
              <DetailsStep
                data={data}
                ageYears={ageYears}
                hasAge={hasAge}
                heightCm={heightCm}
                weightKg={currentWeightKg}
                onChange={update}
                onHeightUnitChange={changeHeightUnit}
                onWeightUnitChange={changeWeightUnit}
              />
            ) : null}
            {step === 5 && isManualTargetMode ? (
              <ManualTargetsStep
                targets={data.targetOverrides ?? data.existingTargets}
                onCommit={changeTarget}
              />
            ) : null}
            {step === 5 && !isManualTargetMode ? (
              <ActivityStep data={data} onChange={update} />
            ) : null}
            {step === 6 ? (
              <ReviewStep
                data={data}
                targets={targetValues}
                targetsValid={manualTargetsValid}
                calculation={calculation.targets}
                calculationError={calculation.error}
                isManual={isManualTargetMode}
                onCommit={changeTarget}
              />
            ) : null}
          </div>

          <div className="shrink-0 border-t border-white/10 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
            <div className="flex gap-2">
              {step > setupStartsAt ? (
                <button
                  type="button"
                  onClick={() => goTo((step - 1) as NutritionOnboardingStep)}
                  className={CARD_BUTTON_CLASS}
                >
                  Back
                </button>
              ) : profileSetupComplete ? (
                <button
                  type="button"
                  onClick={() => router.push("/today")}
                  className={CARD_BUTTON_CLASS}
                >
                  Not now
                </button>
              ) : null}
              {step < STEP_COUNT ? (
                <button
                  key="next"
                  type="button"
                  onClick={() => goTo((step + 1) as NutritionOnboardingStep)}
                  disabled={!canContinue}
                  className={`${SUBMIT_BUTTON_CLASS} flex-1`}
                >
                  Next
                </button>
              ) : (
                <button
                  key="finish"
                  type="submit"
                  disabled={saving || !canContinue}
                  className={`${SUBMIT_BUTTON_CLASS} flex-1`}
                >
                  {saving ? "Saving..." : "Finish setup"}
                </button>
              )}
            </div>
            <InlineError>{error}</InlineError>
          </div>
        </form>
      </div>
    </div>
  );
}
