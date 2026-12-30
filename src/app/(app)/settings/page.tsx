"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import {
  onSnapshot,
  serverTimestamp,
  setDoc,
  type PartialWithFieldValue,
} from "firebase/firestore";

import { useAuth } from "@/lib/auth/useAuth";
import { profilePath } from "@/lib/db/paths";
import type { Profile, Timezone, UnitSystem } from "@/lib/db/types";

import CustomCategoriesSection from "@/components/settings/CustomCategoriesSection";
import DangerZoneSection from "@/components/settings/DangerZoneSection";
import DayWindowSection from "@/components/settings/DayWindowSection";
import IntegrationsSection from "@/components/settings/IntegrationsSection";
import NotificationsSection from "@/components/settings/NotificationsSection";
import SettingRow, { SETTING_FIELD_CLASS, SettingRows } from "@/components/settings/SettingRow";
import TargetInput from "@/components/settings/TargetInput";
import TimezoneSelect, { detectTimezone } from "@/components/settings/TimezoneSelect";
import { AppearanceSection } from "@/components/settings/AppearanceRuntime";
import InstallPrompt from "@/components/InstallPrompt";
import RecurringFeesSection from "@/components/money/RecurringFeesSection";
import Card, { CardSkeleton, InlineError } from "@/components/ui/Card";
import Choice from "@/components/ui/Choice";
import PageHeader from "@/components/ui/PageHeader";
import PageTabs from "@/components/ui/PageTabs";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { REPORTING_CURRENCY_OPTIONS } from "@/lib/money/currency";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { computeLocalDate } from "@/lib/workout/scheduling";

/** Each is also a link, such as /settings#targets. */
const SECTIONS = [
  { id: "appearance", label: "Appearance" },
  { id: "preferences", label: "Preferences" },
  { id: "targets", label: "Targets" },
  { id: "schedule", label: "Schedule" },
  { id: "integrations", label: "Integrations" },
  { id: "money", label: "Finances" },
  { id: "account", label: "Account" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const UNITS: readonly { id: UnitSystem; label: string }[] = [
  { id: "metric", label: "Metric (kg)" },
  { id: "imperial", label: "Imperial (lb)" },
];

function sectionFromHash(): SectionId | null {
  const id = window.location.hash.slice(1);
  return SECTIONS.find((section) => section.id === id)?.id ?? null;
}

/** "Philippine peso (PHP)" */
function currencyLabel(code: string): string {
  try {
    const name = new Intl.DisplayNames("en", { type: "currency" }).of(code);
    return name && name !== code ? `${name} (${code})` : code;
  } catch {
    return code;
  }
}

type SaveState = "idle" | "saving" | "saved" | "error";

const SAVED_INDICATOR_MS = 1500;

export default function SettingsPage() {
  const router = useRouter();
  const [section, setSection] = useState<SectionId>("appearance");
  const [connectResult, setConnectResult] = useState<"connected" | "error" | null>(null);
  const { user, signOut } = useAuth();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  // Links such as /settings#targets open their section. Google sends people
  // back with ?googleCalendar=, whose outcome shows in Integrations.
  useEffect(() => {
    const openLinked = () => {
      const linked = sectionFromHash();
      if (linked) setSection(linked);
    };
    openLinked();
    const result = new URLSearchParams(window.location.search).get("googleCalendar");
    if (result) {
      setConnectResult(result === "connected" ? "connected" : "error");
      setSection("integrations");
      window.history.replaceState(null, "", "/settings#integrations");
    }
    window.addEventListener("hashchange", openLinked);
    return () => window.removeEventListener("hashchange", openLinked);
  }, []);

  const openSection = (next: SectionId) => {
    setSection(next);
    window.history.replaceState(null, "", `/settings#${next}`);
  };

  // Debounce timer for clearing the "Saved" indicator.
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---------------------------------------------------------------------------
  // Subscribe to the user's profile doc.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!user?.uid) return;
    const ref = profilePath(user.uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        const data = snap.data();
        setProfile(data ?? null);
        setProfileLoaded(true);
        setLoadError(null);
      },
      (err) => {
        console.error("Settings failed to load", err);
        setLoadError("Couldn't load your settings. Reload the page to try again.");
        setProfileLoaded(true);
      },
    );
    return () => unsub();
  }, [user?.uid]);

  // Clean up any pending "Saved" timer on unmount.
  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  // ---------------------------------------------------------------------------
  // Persist a partial profile update.
  // ---------------------------------------------------------------------------
  const persist = useCallback(
    async (patch: Partial<Profile>) => {
      if (!user?.uid) return;
      setSaveState("saving");
      setSaveError(null);
      try {
        // Use setDoc with merge:true so we can pass a partial payload while
        // still going through the typed converter. `serverTimestamp()` is a
        // FieldValue sentinel that Firestore resolves on write — the converter
        // types `updatedAt` as Timestamp, and `PartialWithFieldValue<T>` is the
        // SDK's escape hatch for exactly this case.
        const payload: PartialWithFieldValue<Profile> = {
          ...patch,
          updatedAt: serverTimestamp(),
        };
        const write = setDoc(profilePath(user.uid), payload, { merge: true });
        // Offline, the change is safe on the device and is sent later.
        write.catch((err) => console.error("Saving settings failed", err));
        await waitForWriteAcknowledgement(write);

        setSaveState("saved");
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
        savedTimerRef.current = setTimeout(() => {
          setSaveState((s) => (s === "saved" ? "idle" : s));
        }, SAVED_INDICATOR_MS);
      } catch {
        setSaveState("error");
        setSaveError("Couldn't save that. Try again.");
      }
    },
    [user?.uid],
  );

  // ---------------------------------------------------------------------------
  // Field handlers.
  // ---------------------------------------------------------------------------

  const handleUnitChange = useCallback(
    (next: UnitSystem) => {
      if (profile?.unitSystem === next) return;
      void persist({ unitSystem: next });
    },
    [profile, persist],
  );

  const handleTimezoneChange = useCallback(
    (next: Timezone) => {
      if (profile?.timezone === next) return;
      void persist({ timezone: next });
    },
    [profile, persist],
  );

  const handleCurrencyChange = useCallback(
    (next: string) => {
      if (profile?.currency === next) return;
      void persist({ currency: next });
    },
    [profile, persist],
  );

  const handleProteinCommit = useCallback(
    (next: number) => {
      if (profile?.proteinTargetG === next) return;
      void persist({ proteinTargetG: next });
    },
    [profile, persist],
  );

  const handleWeeklyGainCommit = useCallback(
    (next: number) => {
      if (profile?.weeklyGainLb === next) return;
      void persist({ weeklyGainLb: next });
    },
    [profile, persist],
  );

  const handleCalorieCommit = useCallback(
    (next: number) => {
      if (profile?.calorieTargetKcal === next) return;
      void persist({ calorieTargetKcal: next });
    },
    [profile, persist],
  );

  const handleCarbCommit = useCallback(
    (next: number) => {
      if (profile?.carbTargetG === next) return;
      void persist({ carbTargetG: next });
    },
    [profile, persist],
  );

  const handleFatCommit = useCallback(
    (next: number) => {
      if (profile?.fatTargetG === next) return;
      void persist({ fatTargetG: next });
    },
    [profile, persist],
  );

  // ---------------------------------------------------------------------------
  // Sign-out (preserved from fn-2-6wx.3).
  // ---------------------------------------------------------------------------
  const handleSignOut = async () => {
    setSignOutError(null);
    setSigningOut(true);
    try {
      await signOut();
      router.replace("/login");
    } catch (err) {
      console.error("Signing out failed", err);
      setSignOutError("Couldn't sign you out. Try again.");
      setSigningOut(false);
    }
  };

  const detectedTz = profile ? null : detectTimezone();
  const settingsTz = profile?.timezone ?? detectedTz ?? "UTC";
  const today = computeLocalDate(new Date(), settingsTz);
  const currency = profile?.currency ?? "PHP";
  const supportedCurrencies: readonly string[] = REPORTING_CURRENCY_OPTIONS;
  // Wait for the first answer, so nobody sees or taps values that are not
  // theirs. After that, a missing profile still shows sensible defaults.
  const needsProfile = section === "preferences" || section === "targets";

  return (
    <div className="space-y-3">
      <PageHeader title="Settings">
        <SaveIndicator state={saveState} />
      </PageHeader>
      <div className="pb-2">
        <PageTabs label="Settings" tabs={SECTIONS} active={section} onChange={openSection} />
      </div>
      <InlineError>{loadError}</InlineError>
      <InlineError>{saveError}</InlineError>

      {section === "appearance" ? <AppearanceSection /> : null}

      {needsProfile && !profileLoaded ? (
        <div role="status">
          <span className="sr-only">Loading settings</span>
          <CardSkeleton />
        </div>
      ) : null}

      {section === "preferences" && profileLoaded ? (
        <Card id="settings-preferences" title="Preferences">
          <SettingRows>
            <SettingRow title="Units" detail="What you logged before is shown in them too">
              {UNITS.map(({ id, label }) => (
                <Choice
                  key={id}
                  selected={(profile?.unitSystem ?? "imperial") === id}
                  onClick={() => handleUnitChange(id)}
                >
                  {label}
                </Choice>
              ))}
            </SettingRow>
            <SettingRow
              title="Timezone"
              detail={
                detectedTz ? `Detected: ${detectedTz}` : "Decides when your day changes"
              }
              htmlFor="settings-timezone"
            >
              <TimezoneSelect
                id="settings-timezone"
                value={profile?.timezone ?? detectTimezone()}
                onChange={handleTimezoneChange}
              />
            </SettingRow>
            <SettingRow
              title="Reporting currency"
              detail="Used for combined totals in Finances"
              htmlFor="settings-reporting-currency"
            >
              <select
                id="settings-reporting-currency"
                value={currency}
                onChange={(event) => handleCurrencyChange(event.target.value)}
                className={SETTING_FIELD_CLASS}
              >
                {!supportedCurrencies.includes(currency) ? (
                  <option value={currency}>{currencyLabel(currency)}</option>
                ) : null}
                {REPORTING_CURRENCY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {currencyLabel(option)}
                  </option>
                ))}
              </select>
            </SettingRow>
          </SettingRows>
        </Card>
      ) : null}

      {section === "targets" && profileLoaded ? (
        <Card id="settings-targets" title="Targets">
          <p className="text-sm text-neutral-400">
            Used on Home, Nutrition and Today. Leave one blank to go without it.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TargetInput
              id="settings-calories-target"
              label="Daily calories"
              value={profile?.calorieTargetKcal ?? 0}
              onCommit={handleCalorieCommit}
              unit="kcal / day"
              min={0}
              max={20000}
              step={10}
            />
            <TargetInput
              id="settings-protein-target"
              label="Daily protein"
              value={profile?.proteinTargetG ?? 0}
              onCommit={handleProteinCommit}
              unit="g / day"
              min={0}
              max={500}
              step={1}
            />
            <TargetInput
              id="settings-carbs-target"
              label="Daily carbohydrates"
              value={profile?.carbTargetG ?? 0}
              onCommit={handleCarbCommit}
              unit="g / day"
              min={0}
              max={1000}
              step={5}
            />
            <TargetInput
              id="settings-fat-target"
              label="Daily fat"
              value={profile?.fatTargetG ?? 0}
              onCommit={handleFatCommit}
              unit="g / day"
              min={0}
              max={500}
              step={1}
            />
            <TargetInput
              id="settings-weekly-gain"
              label="Weekly bodyweight gain"
              value={profile?.weeklyGainLb ?? 0}
              onCommit={handleWeeklyGainCommit}
              unit="lb / week"
              min={-5}
              max={5}
              step={0.1}
            />
          </div>
        </Card>
      ) : null}

      {section === "schedule" ? (
        <>
          <DayWindowSection />
          <NotificationsSection />
        </>
      ) : null}

      {section === "integrations" ? <IntegrationsSection connectResult={connectResult} /> : null}

      {section === "money" ? (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <CustomCategoriesSection />
          {user?.uid ? (
            <RecurringFeesSection
              uid={user.uid}
              profile={profile}
              currency={currency}
              today={today}
            />
          ) : null}
        </div>
      ) : null}

      {section === "account" ? (
        <>
          <Card id="settings-account" title="Account">
            <p className="break-words text-sm text-neutral-400">
              {user?.email ? `Signed in as ${user.email}` : "Signed in"}
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className={`${CARD_BUTTON_CLASS} mt-4`}
            >
              <LogOut aria-hidden="true" className="h-4 w-4" />
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
            <InlineError>{signOutError}</InlineError>
          </Card>
          <InstallPrompt />
          <DangerZoneSection />
        </>
      ) : null}
    </div>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  return (
    <span
      role="status"
      data-state={state}
      className={state === "saved" ? "text-sm text-emerald-300" : "text-sm text-neutral-400"}
    >
      {state === "saving" ? "Saving..." : state === "saved" ? "Saved" : null}
    </span>
  );
}
