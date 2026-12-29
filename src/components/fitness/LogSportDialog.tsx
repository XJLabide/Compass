"use client";

import { useEffect, useState, type FormEvent } from "react";

import { InlineError } from "@/components/ui/Card";
import ChoiceGroup from "@/components/ui/ChoiceGroup";
import { TextAreaField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { useAuth } from "@/lib/auth/useAuth";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import type { MatchOutcome } from "@/lib/db/types";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { logActivity, optionalNumber, optionalText } from "./logActivity";

export const SPORTS = [
  "Basketball",
  "Soccer",
  "Tennis",
  "Swimming",
  "Cycling",
  "Badminton",
  "Volleyball",
  "Martial Arts",
  "General Sports",
];
const OTHER = "Other";
const SPORT_OPTIONS = [...SPORTS, OTHER].map((name) => ({ id: name, label: name }));

const GAME_TYPES = [
  { id: "casual", label: "Casual session" },
  { id: "match", label: "Competitive match" },
] as const;
const OUTCOMES: { id: MatchOutcome; label: string }[] = [
  { id: "win", label: "Win" },
  { id: "loss", label: "Loss" },
  { id: "draw", label: "Draw" },
];
const INTENSITIES = [
  { id: "low", label: "Low" },
  { id: "moderate", label: "Moderate" },
  { id: "high", label: "High" },
] as const;

const EMPTY = {
  otherName: "",
  gameType: "casual" as (typeof GAME_TYPES)[number]["id"],
  outcome: "win" as MatchOutcome,
  score: "",
  opponent: "",
  minutes: "60",
  intensity: "moderate" as (typeof INTENSITIES)[number]["id"],
  calories: "",
  averageBpm: "",
  peakBpm: "",
  notes: "",
};

/** Stays mounted while closed, so closing it by accident loses nothing. */
export default function LogSportDialog({
  open,
  onOpenChange,
  initialSport = SPORTS[0],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSport?: string;
}) {
  const { user } = useAuth();
  const { actualDate } = useActiveDay();
  const [sport, setSport] = useState(initialSport);
  const [draft, setDraft] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setSport(initialSport);
  }, [open, initialSport]);

  const change = (next: Partial<typeof EMPTY>) => setDraft((prev) => ({ ...prev, ...next }));
  const set = (key: keyof typeof EMPTY) => (event: { target: { value: string } }) =>
    change({ [key]: event.target.value });
  const isMatch = draft.gameType === "match";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user?.uid || saving) return;
    const name = sport === OTHER ? draft.otherName.trim() : sport;
    const minutes = parseFloat(draft.minutes) || 0;
    const averageBpm = draft.averageBpm ? Number(draft.averageBpm) : undefined;
    const peakBpm = draft.peakBpm ? Number(draft.peakBpm) : undefined;
    if (!name) return setError("Enter the name of the sport.");
    if (minutes <= 0) return setError("Enter how long you played.");
    if (averageBpm !== undefined && peakBpm !== undefined && peakBpm < averageBpm) {
      return setError("Peak heart rate can't be lower than the average.");
    }

    setSaving(true);
    setError(null);
    try {
      await logActivity(user.uid, actualDate, {
        name,
        activityType: "sports",
        sportName: name,
        gameType: draft.gameType,
        matchOutcome: isMatch ? draft.outcome : "none",
        score: isMatch ? optionalText(draft.score) : undefined,
        opponent: isMatch ? optionalText(draft.opponent) : undefined,
        intensity: draft.intensity,
        durationMin: Math.round(minutes),
        caloriesBurned: optionalNumber(draft.calories),
        averageHeartRateBpm: averageBpm,
        maxHeartRateBpm: peakBpm,
        notes: optionalText(draft.notes),
      });
      setDraft(EMPTY);
      onOpenChange(false);
    } catch {
      setError("Couldn't save that activity. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const heartRate = {
    unit: "bpm",
    type: "number",
    inputMode: "numeric",
    min: "30",
    max: "250",
    step: "1",
    className: "tabular-nums",
  } as const;

  return (
    <PageDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Log sport"
      description="A sport and a time are enough."
    >
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <PageDialogBody>
          <div className="space-y-5 pt-1">
            <ChoiceGroup label="Sport" options={SPORT_OPTIONS} value={sport} onChange={setSport} />
            {sport === OTHER ? (
              <TextField
                id="sport-name"
                label="Sport name"
                maxLength={80}
                value={draft.otherName}
                onChange={set("otherName")}
              />
            ) : null}
            <TextField
              id="sport-duration"
              label="Duration"
              unit="min"
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              className="tabular-nums"
              value={draft.minutes}
              onChange={set("minutes")}
            />
            <ChoiceGroup
              label="Game"
              options={GAME_TYPES}
              value={draft.gameType}
              onChange={(gameType) => change({ gameType })}
            />
            {isMatch ? (
              <>
                <ChoiceGroup
                  label="Result"
                  options={OUTCOMES}
                  value={draft.outcome}
                  onChange={(outcome) => change({ outcome })}
                />
                <div className="grid grid-cols-2 gap-3">
                  <TextField
                    id="sport-score"
                    label="Final score"
                    placeholder="21-18"
                    value={draft.score}
                    onChange={set("score")}
                  />
                  <TextField
                    id="sport-opponent"
                    label="Opponent"
                    value={draft.opponent}
                    onChange={set("opponent")}
                  />
                </div>
              </>
            ) : null}
            <ChoiceGroup
              label="Intensity"
              options={INTENSITIES}
              value={draft.intensity}
              onChange={(intensity) => change({ intensity })}
            />
            <TextField
              id="sport-calories"
              label="Calories, optional"
              unit="kcal"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              className="tabular-nums"
              value={draft.calories}
              onChange={set("calories")}
            />
            <div role="group" aria-label="Heart rate, optional" className="grid grid-cols-2 gap-3">
              <TextField
                id="sport-average-bpm"
                label="Average"
                {...heartRate}
                value={draft.averageBpm}
                onChange={set("averageBpm")}
              />
              <TextField
                id="sport-peak-bpm"
                label="Peak"
                {...heartRate}
                value={draft.peakBpm}
                onChange={set("peakBpm")}
              />
            </div>
            <TextAreaField
              id="sport-notes"
              label="Notes, optional"
              rows={2}
              value={draft.notes}
              onChange={set("notes")}
            />
          </div>
        </PageDialogBody>
        <PageDialogFooter>
          <button type="submit" disabled={saving} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
            {saving ? "Saving..." : "Log sport"}
          </button>
          <InlineError>{error}</InlineError>
        </PageDialogFooter>
      </form>
    </PageDialog>
  );
}
