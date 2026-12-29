"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";

import SettingRow, { SettingRows } from "@/components/settings/SettingRow";
import Card from "@/components/ui/Card";
import Choice from "@/components/ui/Choice";

export type AccentId = "cyan" | "lime" | "amber" | "rose" | "violet";
export type DensityId = "comfortable" | "compact";
export type MotionId = "full" | "reduced";

export type AppearancePreferences = {
  accent: AccentId;
  density: DensityId;
  motion: MotionId;
};

const STORAGE_KEY = "compass.appearance.v1";

const DEFAULT_PREFS: AppearancePreferences = {
  accent: "cyan",
  density: "comfortable",
  motion: "full",
};

const ACCENTS: ReadonlyArray<{
  id: AccentId;
  label: string;
  rgb: string;
  hex: string;
}> = [
  { id: "cyan", label: "Cyan", rgb: "34 211 238", hex: "#22d3ee" },
  { id: "lime", label: "Lime", rgb: "163 230 53", hex: "#a3e635" },
  { id: "amber", label: "Amber", rgb: "245 158 11", hex: "#f59e0b" },
  { id: "rose", label: "Rose", rgb: "251 113 133", hex: "#fb7185" },
  { id: "violet", label: "Violet", rgb: "192 132 252", hex: "#c084fc" },
];

const DENSITIES: ReadonlyArray<{ id: DensityId; label: string }> = [
  { id: "comfortable", label: "Comfortable" },
  { id: "compact", label: "Compact" },
];

const MOTION: ReadonlyArray<{ id: MotionId; label: string }> = [
  { id: "full", label: "Full" },
  { id: "reduced", label: "Reduced" },
];

function normalizePreferences(value: unknown): AppearancePreferences {
  if (!value || typeof value !== "object") return DEFAULT_PREFS;
  const partial = value as Partial<AppearancePreferences>;
  const accent = ACCENTS.find((item) => item.id === partial.accent)?.id;
  const density = DENSITIES.find((item) => item.id === partial.density)?.id;
  const motion = MOTION.find((item) => item.id === partial.motion)?.id;
  return {
    accent: accent ?? DEFAULT_PREFS.accent,
    density: density ?? DEFAULT_PREFS.density,
    motion: motion ?? DEFAULT_PREFS.motion,
  };
}

function readPreferences(): AppearancePreferences {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    return normalizePreferences(
      JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null"),
    );
  } catch {
    return DEFAULT_PREFS;
  }
}

export function applyAppearancePreferences(prefs: AppearancePreferences) {
  if (typeof document === "undefined") return;
  const accent = ACCENTS.find((a) => a.id === prefs.accent) ?? ACCENTS[0];
  document.documentElement.style.setProperty("--app-accent-rgb", accent.rgb);
  document.documentElement.dataset.uiDensity = prefs.density;
  document.documentElement.dataset.uiMotion = prefs.motion;
}

export default function AppearanceRuntime() {
  useEffect(() => {
    applyAppearancePreferences(readPreferences());
  }, []);

  return null;
}

export function AppearanceSection() {
  const [prefs, setPrefs] = useState<AppearancePreferences>(DEFAULT_PREFS);

  useEffect(() => {
    const next = readPreferences();
    setPrefs(next);
    applyAppearancePreferences(next);
  }, []);

  const updatePrefs = (patch: Partial<AppearancePreferences>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    applyAppearancePreferences(next);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  return (
    <Card id="settings-appearance" title="Appearance">
      <p className="text-sm text-neutral-400">Saved on this device.</p>
      <SettingRows>
        <SettingRow title="Accent" detail="Links, selection and focus">
          {ACCENTS.map((accent) => {
            const isSelected = prefs.accent === accent.id;
            return (
              <button
                key={accent.id}
                type="button"
                aria-label={`${accent.label} accent`}
                aria-pressed={isSelected}
                onClick={() => updatePrefs({ accent: accent.id })}
                className={clsx(
                  "flex h-11 w-11 items-center justify-center rounded-full border-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                  isSelected ? "border-white" : "border-transparent hover:border-white/30",
                )}
              >
                <span
                  aria-hidden="true"
                  className="h-7 w-7 rounded-full"
                  style={{ backgroundColor: accent.hex }}
                />
              </button>
            );
          })}
        </SettingRow>
        <SettingRow title="Density">
          {DENSITIES.map(({ id, label }) => (
            <Choice
              key={id}
              selected={prefs.density === id}
              onClick={() => updatePrefs({ density: id })}
            >
              {label}
            </Choice>
          ))}
        </SettingRow>
        <SettingRow title="Motion" detail="Reduced turns off movement">
          {MOTION.map(({ id, label }) => (
            <Choice
              key={id}
              selected={prefs.motion === id}
              onClick={() => updatePrefs({ motion: id })}
            >
              {label}
            </Choice>
          ))}
        </SettingRow>
      </SettingRows>
    </Card>
  );
}
