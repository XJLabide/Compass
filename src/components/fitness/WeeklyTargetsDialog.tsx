"use client";

import { serverTimestamp, updateDoc } from "firebase/firestore";
import { useState, type FormEvent } from "react";

import { InlineError } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { profilePath } from "@/lib/db/paths";
import type { Profile } from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

type Goals = NonNullable<Profile["fitnessGoals"]>;

const FIELDS = [
  { key: "strengthSessions", label: "Strength", unit: "sessions", min: 1, max: 14, step: 1 },
  { key: "runningKm", label: "Running", unit: "km", min: 0.1, max: 1000, step: 0.1 },
  { key: "sportsMinutes", label: "Sports", unit: "min", min: 1, max: 10080, step: 1 },
] as const;

export default function WeeklyTargetsDialog({
  open,
  onOpenChange,
  uid,
  goals,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  uid: string;
  goals?: Goals;
}) {
  return (
    <PageDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Weekly targets"
      description="All optional. Leave one blank to track it without a target."
    >
      <TargetsForm uid={uid} goals={goals} onSaved={() => onOpenChange(false)} />
    </PageDialog>
  );
}

function TargetsForm({
  uid,
  goals,
  onSaved,
}: {
  uid: string;
  goals?: Goals;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(() => ({
    strengthSessions: goals?.strengthSessions?.toString() ?? "",
    runningKm: goals?.runningKm?.toString() ?? "",
    sportsMinutes: goals?.sportsMinutes?.toString() ?? "",
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Goals = {};
    for (const { key } of FIELDS) {
      if (draft[key]) next[key] = Number(draft[key]);
    }
    setSaving(true);
    setError(null);
    try {
      await waitForWriteAcknowledgement(
        updateDoc(profilePath(uid), { fitnessGoals: next, updatedAt: serverTimestamp() }),
      );
      onSaved();
    } catch {
      setError("Couldn't save your targets. Try again.");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <PageDialogBody>
        <div className="grid gap-4 pt-1 sm:grid-cols-3">
          {FIELDS.map(({ key, label, unit, min, max, step }) => (
            <TextField
              key={key}
              id={`target-${key}`}
              label={label}
              unit={unit}
              type="number"
              inputMode={step < 1 ? "decimal" : "numeric"}
              min={min}
              max={max}
              step={step}
              className="tabular-nums"
              value={draft[key]}
              onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
            />
          ))}
        </div>
      </PageDialogBody>
      <PageDialogFooter>
        <button type="submit" disabled={saving} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
          {saving ? "Saving..." : "Save targets"}
        </button>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
    </form>
  );
}
