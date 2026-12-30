"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

import NumberStepper from "@/components/workout/NumberStepper";
import { InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { SelectField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import type { LoggedSet, UnitSystem } from "@/lib/db/types";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { weightUnitLabel } from "@/lib/workout/units";
import {
  parseTyped,
  RPE_VALUES,
  setText,
  steppedReps,
  steppedWeight,
  typedWeightKg,
  weightText,
} from "@/lib/workout/setInput";

export interface EditableSet {
  set: LoggedSet;
  /** "Set 2 of Back squat" */
  title: string;
}

interface EditActions {
  onSave: (
    order: number,
    updates: { weightKg: number; reps: number; rpe?: number },
  ) => Promise<void>;
  onDelete: (order: number) => Promise<void>;
  onClose: () => void;
}

/** Changes or removes a set that is already on the server. */
export default function EditSetDialog({
  open,
  editing,
  unitSystem,
  online,
  ...actions
}: {
  open: boolean;
  /** Kept while the dialog closes. */
  editing: EditableSet | null;
  unitSystem: UnitSystem;
  online: boolean;
} & EditActions) {
  if (!editing) return null;
  return (
    <PageDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) actions.onClose();
      }}
      title={editing.title}
      description={
        online
          ? "Changing a saved set needs a connection."
          : "You are offline. You can change it once you are back online."
      }
    >
      <EditForm set={editing.set} unitSystem={unitSystem} online={online} {...actions} />
    </PageDialog>
  );
}

function EditForm({
  set,
  unitSystem,
  online,
  onSave,
  onDelete,
  onClose,
}: { set: LoggedSet; unitSystem: UnitSystem; online: boolean } & EditActions) {
  const [weight, setWeight] = useState(weightText(set.weightKg, unitSystem));
  const [reps, setReps] = useState(String(set.reps));
  const [rpe, setRpe] = useState(set.rpe ? String(set.rpe) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const weightKg = typedWeightKg(weight, unitSystem, set.weightKg);
  const repCount = Math.floor(parseTyped(reps) ?? 0);
  const canSave = online && !busy && weightKg !== null && repCount >= 1;

  const run = async (change: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await change();
      onClose();
    } catch (cause) {
      // These messages are written for the person, such as "This set changed".
      setError(cause instanceof Error ? cause.message : "Couldn't save that. Try again.");
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSave || weightKg === null) return;
        void run(() =>
          onSave(set.order, { weightKg, reps: repCount, rpe: rpe ? Number(rpe) : undefined }),
        );
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <PageDialogBody>
        <div className="space-y-4 pt-1">
          <div className="flex gap-2.5">
            <NumberStepper
              id="edit-weight"
              label="Weight"
              hint={weightUnitLabel(unitSystem)}
              value={weight}
              allowDecimals
              onChange={setWeight}
              onStep={(direction) => setWeight(steppedWeight(weight, direction, unitSystem))}
            />
            <NumberStepper
              id="edit-reps"
              label="Reps"
              value={reps}
              onChange={setReps}
              onStep={(direction) => setReps(steppedReps(reps, direction))}
            />
          </div>
          <SelectField
            id="edit-rpe"
            label="RPE, optional"
            value={rpe}
            onChange={(event) => setRpe(event.target.value)}
          >
            <option value="">Left out</option>
            {RPE_VALUES.map((number) => (
              <option key={number} value={number}>
                {number}
              </option>
            ))}
          </SelectField>
        </div>
      </PageDialogBody>
      <PageDialogFooter>
        <div className="space-y-2">
          <button type="submit" disabled={!canSave} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
            {busy ? "Saving..." : "Save set"}
          </button>
          <button
            type="button"
            disabled={!online || busy}
            onClick={() => setConfirming(true)}
            className={`${CARD_BUTTON_CLASS} w-full !text-rose-300`}
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            Delete set
          </button>
        </div>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
      <ConfirmDialog
        open={confirming}
        tone="danger"
        title="Delete this set?"
        description={setText(set, unitSystem)}
        confirmLabel="Delete"
        onConfirm={() => {
          setConfirming(false);
          void run(() => onDelete(set.order));
        }}
        onCancel={() => setConfirming(false)}
      />
    </form>
  );
}
