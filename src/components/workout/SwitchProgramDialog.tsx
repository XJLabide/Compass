"use client";

import { useState } from "react";
import { serverTimestamp, setDoc } from "firebase/firestore";
import { Check } from "lucide-react";
import clsx from "clsx";

import { InlineError } from "@/components/ui/Card";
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
          {options.map(({ id, name, description, detail }) => {
            const isSelected = id === selected;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelected(id)}
                className={clsx(
                  "flex w-full items-start gap-3 rounded-2xl border-2 bg-[#2a2a2e] p-4 text-left transition-colors hover:bg-[#303034] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                  isSelected ? "border-accent" : "border-transparent",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-white">{name}</span>
                  <span className="mt-0.5 block text-sm text-neutral-200">{description}</span>
                  {detail ? (
                    <span className="mt-1 block text-sm text-neutral-400">{detail}</span>
                  ) : null}
                </span>
                <span
                  aria-hidden="true"
                  className={clsx(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2",
                    isSelected ? "border-accent bg-accent text-neutral-950" : "border-neutral-400",
                  )}
                >
                  {isSelected ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
                </span>
              </button>
            );
          })}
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
