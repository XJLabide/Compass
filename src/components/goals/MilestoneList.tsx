"use client";

import { useState, type FormEvent } from "react";
import { Pencil, Plus } from "lucide-react";

import CheckRow from "@/components/ui/CheckRow";
import { TextField } from "@/components/ui/Field";
import type { GoalMilestone } from "@/lib/db/types";
import {
  GOAL_TITLE_MAX_LENGTH,
  makeId,
  MAX_MILESTONES,
  placeMilestone,
  toggleMilestone,
} from "@/lib/goals/goals";
import { dueLabel, shortDate } from "@/lib/today/dates";
import { CARD_BUTTON_CLASS, QUIET_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** A goal's milestones: tick, add, change and remove them. */
export default function MilestoneList({
  milestones,
  today,
  busy,
  onSave,
}: {
  milestones: GoalMilestone[];
  today: string;
  busy: boolean;
  /** Resolves to false when it could not be saved. */
  onSave: (milestones: GoalMilestone[]) => Promise<boolean>;
}) {
  /** The id being changed, or "new". */
  const [editing, setEditing] = useState<string | null>(null);
  const close = () => setEditing(null);
  const saveAndClose = async (key: string, next: GoalMilestone[]) => {
    if (!(await onSave(next))) return;
    // Another one may have been opened while this was saving.
    setEditing((current) => (current === key ? null : current));
  };

  return (
    <div>
      <h3 className="text-sm font-medium text-neutral-200">Milestones</h3>
      {milestones.length > 0 ? (
        <ul className="mt-1 divide-y divide-white/10">
          {milestones.map((milestone) =>
            editing === milestone.id ? (
              <li key={milestone.id} className="py-3">
                <MilestoneForm
                  milestone={milestone}
                  busy={busy}
                  onSave={(next) =>
                    void saveAndClose(milestone.id, placeMilestone(milestones, next))
                  }
                  onRemove={() =>
                    void saveAndClose(
                      milestone.id,
                      milestones.filter(({ id }) => id !== milestone.id),
                    )
                  }
                  onCancel={close}
                />
              </li>
            ) : (
              <li key={milestone.id} className="flex items-center gap-2 py-0.5">
                <div className="min-w-0 flex-1">
                  <CheckRow
                    label={milestone.title}
                    checked={milestone.done}
                    busy={busy}
                    onToggle={() => void onSave(toggleMilestone(milestones, milestone.id))}
                    detail={
                      milestone.dueDate ? (
                        <MilestoneDate milestone={milestone} today={today} />
                      ) : undefined
                    }
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Edit ${milestone.title}`}
                  onClick={() => setEditing(milestone.id)}
                  className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                >
                  <Pencil aria-hidden="true" className="h-4 w-4" />
                </button>
              </li>
            ),
          )}
        </ul>
      ) : null}
      {editing === "new" ? (
        <div className="pt-3">
          <MilestoneForm
            busy={busy}
            onSave={(next) => void saveAndClose("new", placeMilestone(milestones, next))}
            onCancel={close}
          />
        </div>
      ) : milestones.length < MAX_MILESTONES ? (
        <button
          type="button"
          onClick={() => setEditing("new")}
          className={`${CARD_BUTTON_CLASS} mt-2`}
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          Add milestone
        </button>
      ) : null}
    </div>
  );
}

/** When an open milestone is due, or the date a finished one had. */
export function MilestoneDate({
  milestone: { dueDate, done },
  today,
}: {
  milestone: GoalMilestone;
  today: string;
}) {
  if (!dueDate) return null;
  if (done) return <>{shortDate(dueDate)}</>;
  return (
    <span className={dueDate < today ? "text-rose-300" : undefined}>
      {dueLabel(dueDate, today)}
    </span>
  );
}

function MilestoneForm({
  milestone,
  busy,
  onSave,
  onRemove,
  onCancel,
}: {
  milestone?: GoalMilestone;
  busy: boolean;
  onSave: (milestone: GoalMilestone) => void;
  onRemove?: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(milestone?.title ?? "");
  const [dueDate, setDueDate] = useState(milestone?.dueDate ?? "");
  const canSave = title.trim() !== "" && !busy;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    onSave({
      id: milestone?.id ?? makeId(),
      title: title.trim(),
      done: milestone?.done ?? false,
      // Left out when blank: Firestore does not store undefined.
      ...(dueDate ? { dueDate } : {}),
    });
  };
  return (
    <form
      onSubmit={submit}
      aria-label={milestone ? "Edit milestone" : "New milestone"}
      className="space-y-3"
    >
      <TextField
        id="milestone-title"
        label="Milestone"
        required
        autoFocus
        maxLength={GOAL_TITLE_MAX_LENGTH}
        placeholder="e.g. Finish module 1"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <TextField
        id="milestone-date"
        label="Date, optional"
        type="date"
        value={dueDate}
        onChange={(event) => setDueDate(event.target.value)}
        className="cashflow-date-input [color-scheme:dark]"
      />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!canSave} className={SUBMIT_BUTTON_CLASS}>
          {milestone ? "Save" : "Add"}
        </button>
        <button type="button" onClick={onCancel} className={QUIET_BUTTON_CLASS}>
          Cancel
        </button>
        {onRemove ? (
          <button type="button" disabled={busy} onClick={onRemove} className={QUIET_BUTTON_CLASS}>
            Remove
          </button>
        ) : null}
      </div>
    </form>
  );
}
