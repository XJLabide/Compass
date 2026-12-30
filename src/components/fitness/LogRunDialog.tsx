"use client";

import { useEffect, useState, type FormEvent } from "react";

import { InlineError } from "@/components/ui/Card";
import ChoiceGroup from "@/components/ui/ChoiceGroup";
import { TextAreaField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { useAuth } from "@/lib/auth/useAuth";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import type { RunType } from "@/lib/db/types";
import { formatPace } from "@/lib/fitness/format";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { logActivity, optionalNumber, optionalText } from "./logActivity";

/** Choosing a type fills in its usual distance and time, ready to change. */
const RUN_TYPES: { id: RunType; label: string; km: string; minutes: string }[] = [
  { id: "easy", label: "Easy Run", km: "5.0", minutes: "30" },
  { id: "tempo", label: "5K Tempo", km: "5.0", minutes: "24" },
  { id: "intervals", label: "Interval Sprints", km: "4.0", minutes: "25" },
  { id: "long_run", label: "Long Run", km: "10.0", minutes: "60" },
  { id: "general", label: "General", km: "", minutes: "" },
];

const EMPTY = { km: "", minutes: "", calories: "", notes: "" };

/** Stays mounted while closed, so closing it by accident loses nothing. */
export default function LogRunDialog({
  open,
  onOpenChange,
  initialType = "general",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialType?: RunType;
}) {
  const { user } = useAuth();
  const { actualDate } = useActiveDay();
  const [type, setType] = useState<RunType>("general");
  const [draft, setDraft] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chooseType = (next: RunType) => {
    setType(next);
    const usual = RUN_TYPES.find(({ id }) => id === next);
    if (usual?.km) setDraft((prev) => ({ ...prev, km: usual.km, minutes: usual.minutes }));
  };

  useEffect(() => {
    if (open) chooseType(initialType);
  }, [open, initialType]);

  const km = parseFloat(draft.km) || 0;
  const minutes = parseFloat(draft.minutes) || 0;
  const pace = km > 0 && minutes > 0 ? minutes / km : 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user?.uid || saving) return;
    if (km <= 0 && minutes <= 0) {
      setError("Enter a distance or a time.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await logActivity(user.uid, actualDate, {
        name: RUN_TYPES.find(({ id }) => id === type)?.label ?? "Run",
        activityType: "running",
        runType: type,
        durationMin: minutes > 0 ? Math.round(minutes) : undefined,
        distanceKm: km > 0 ? km : undefined,
        paceMinPerKm: pace > 0 ? Math.round(pace * 100) / 100 : undefined,
        caloriesBurned: optionalNumber(draft.calories),
        notes: optionalText(draft.notes),
      });
      setDraft(EMPTY);
      onOpenChange(false);
    } catch {
      setError("Couldn't save that run. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const set = (key: keyof typeof EMPTY) => (event: { target: { value: string } }) =>
    setDraft({ ...draft, [key]: event.target.value });

  return (
    <PageDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Log run"
      description="A distance or a time is enough."
    >
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <PageDialogBody>
          <div className="space-y-5 pt-1">
            <ChoiceGroup label="Type" options={RUN_TYPES} value={type} onChange={chooseType} />
            <div>
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  id="run-distance"
                  label="Distance"
                  unit="km"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder="5.00"
                  className="tabular-nums"
                  value={draft.km}
                  onChange={set("km")}
                />
                <TextField
                  id="run-duration"
                  label="Duration"
                  unit="min"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  placeholder="25"
                  className="tabular-nums"
                  value={draft.minutes}
                  onChange={set("minutes")}
                />
              </div>
              <p aria-live="polite" className="mt-2 text-sm tabular-nums text-neutral-400">
                {pace > 0
                  ? `Average pace ${formatPace(pace)}`
                  : "Enter both to see your average pace."}
              </p>
            </div>
            <TextField
              id="run-calories"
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
            <TextAreaField
              id="run-notes"
              label="Notes or route, optional"
              rows={2}
              value={draft.notes}
              onChange={set("notes")}
            />
          </div>
        </PageDialogBody>
        <PageDialogFooter>
          <button type="submit" disabled={saving} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
            {saving ? "Saving..." : "Log run"}
          </button>
          <InlineError>{error}</InlineError>
        </PageDialogFooter>
      </form>
    </PageDialog>
  );
}
