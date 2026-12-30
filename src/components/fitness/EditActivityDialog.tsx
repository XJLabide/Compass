"use client";

import { useState, type FormEvent } from "react";
import { updateDoc } from "firebase/firestore";

import { InlineError } from "@/components/ui/Card";
import ChoiceGroup from "@/components/ui/ChoiceGroup";
import { TextAreaField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { sessionPath } from "@/lib/db/paths";
import type { MatchOutcome, SessionDoc } from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { activityChanges, activityDraft, type ActivityDraft } from "@/lib/fitness/editActivity";
import { activityType } from "@/lib/fitness/overview";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { isPastEditWindow } from "@/lib/workout/recovery";

const RESULTS: { id: MatchOutcome; label: string }[] = [
  { id: "none", label: "No result" },
  { id: "win", label: "Win" },
  { id: "loss", label: "Loss" },
  { id: "draw", label: "Draw" },
];

interface Props {
  uid: string;
  id: string;
  session: SessionDoc;
  onClose: () => void;
}

export default function EditActivityDialog({ open, ...form }: { open: boolean } & Props) {
  return (
    <PageDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) form.onClose();
      }}
      title="Edit details"
      description="Only what you change is saved."
    >
      <EditForm {...form} />
    </PageDialog>
  );
}

function EditForm({ uid, id, session: latest, onClose }: Props) {
  // As it was when opened, so an update from the watch cannot replace typing.
  const [session] = useState(latest);
  const [draft, setDraft] = useState(() => activityDraft(session));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kind = activityType(session);
  const isLocked = isPastEditWindow(session);

  const field = (key: Exclude<keyof ActivityDraft, "outcome">) => ({
    id: `activity-${key}`,
    value: draft[key],
    onChange: (event: { target: { value: string } }) =>
      setDraft((current) => ({ ...current, [key]: event.target.value })),
  });
  const number = {
    type: "number",
    inputMode: "decimal",
    min: "0",
    step: "any",
    className: "tabular-nums",
  } as const;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const result = activityChanges(session, draft);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    if (Object.keys(result.changes).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await waitForWriteAcknowledgement(updateDoc(sessionPath(uid, id), result.changes));
      onClose();
    } catch (cause) {
      console.error("Saving the activity failed", cause);
      setError("Couldn't save that. Try again.");
      setSaving(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex min-h-0 flex-1 flex-col">
      <PageDialogBody>
        <div className="space-y-5 pt-1">
          <TextField label={kind === "sports" ? "Sport" : "Name"} maxLength={80} {...field("name")} />
          <div>
            <TextField label="Date" type="date" disabled={isLocked} {...field("date")} />
            {isLocked ? (
              <p className="mt-2 text-sm text-neutral-400">
                It is more than 48 hours old, so its date can&apos;t change any more.
              </p>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Duration" unit="min" {...number} {...field("minutes")} />
            {kind === "sports" ? (
              <TextField label="Score" placeholder="21-18" {...field("score")} />
            ) : (
              <TextField label="Distance" unit="km" {...number} {...field("km")} />
            )}
          </div>
          {kind === "sports" ? (
            <ChoiceGroup
              label="Result"
              options={RESULTS}
              value={draft.outcome}
              onChange={(outcome) => setDraft((current) => ({ ...current, outcome }))}
            />
          ) : null}
          <div role="group" aria-label="Heart rate, optional">
            <p className="text-sm text-neutral-400">Heart rate in bpm, optional</p>
            <div className="mt-2 grid grid-cols-3 gap-3">
              <TextField label="Lowest" {...number} {...field("minimumBpm")} />
              <TextField label="Average" {...number} {...field("averageBpm")} />
              <TextField label="Peak" {...number} {...field("peakBpm")} />
            </div>
          </div>
          <TextField label="Calories, optional" unit="kcal" {...number} {...field("calories")} />
          <TextAreaField label="Notes, optional" {...field("notes")} />
        </div>
      </PageDialogBody>
      <PageDialogFooter>
        <button type="submit" disabled={saving} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
          {saving ? "Saving..." : "Save"}
        </button>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
    </form>
  );
}
