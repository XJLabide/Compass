"use client";

import { useState } from "react";
import { serverTimestamp, setDoc } from "firebase/firestore";

import { InlineError } from "@/components/ui/Card";
import ChoiceCard from "@/components/ui/ChoiceCard";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { PROGRAM_TEMPLATES } from "@/lib/data/programTemplates";
import { programPath } from "@/lib/db/paths";
import type { ProgramDoc } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";

const BLANK = "__blank__";

/**
 * Replaces the whole program with a built-in one or a blank one. Asks first
 * when there is a program to lose.
 */
export default function SwitchProgramDialog({
  open,
  uid,
  currentName,
  onClose,
}: {
  open: boolean;
  uid: string;
  /** The program that would be replaced, if there is one. */
  currentName?: string;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState("upper-lower");
  const [confirming, setConfirming] = useState(false);
  const { busy, error, run } = useGuardedAction("Couldn't switch the program. Try again.");
  const saving = busy.has("switch");

  const apply = async () => {
    setConfirming(false);
    const template = PROGRAM_TEMPLATES.find(({ id }) => id === selected);
    const now = serverTimestamp() as unknown as ProgramDoc["createdAt"];
    const program: ProgramDoc = {
      name: template?.name ?? "My Program",
      sessions: template?.sessions ?? [
        { id: `session-${Date.now().toString(36)}`, name: "Day 1", exercises: [] },
      ],
      createdAt: now,
      updatedAt: now,
    };
    // Replaces everything, including the old weekly schedule.
    if (await run("switch", () => setDoc(programPath(uid), program, { merge: false }))) onClose();
  };

  const options = [
    ...PROGRAM_TEMPLATES.map(({ id, name, description, sessions }) => ({
      id,
      name,
      description,
      detail: `${countLabel(sessions.length, "workout")}: ${sessions.map((session) => session.name).join(", ")}`,
    })),
    { id: BLANK, name: "Start blank", description: "Build it yourself", detail: "" },
  ];

  return (
    <PageDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
      title={currentName ? "Switch program" : "Choose a program"}
      description="You can change any of it afterwards."
    >
      <PageDialogBody>
        <div className="space-y-2">
          {options.map(({ id, ...option }) => (
            <ChoiceCard
              key={id}
              {...option}
              selected={id === selected}
              onClick={() => setSelected(id)}
            />
          ))}
        </div>
      </PageDialogBody>
      <PageDialogFooter>
        <button
          type="button"
          disabled={saving}
          onClick={() => (currentName ? setConfirming(true) : void apply())}
          className={`${SUBMIT_BUTTON_CLASS} w-full`}
        >
          {saving ? "Saving..." : "Use this program"}
        </button>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
      <ConfirmDialog
        open={confirming}
        tone="danger"
        title={`Replace ${currentName}?`}
        description="Its workouts and any changes you made to them are removed. Workouts you already did stay in your history."
        confirmLabel="Replace"
        onConfirm={() => void apply()}
        onCancel={() => setConfirming(false)}
      />
    </PageDialog>
  );
}
