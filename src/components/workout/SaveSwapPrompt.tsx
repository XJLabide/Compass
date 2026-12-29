"use client";

import { InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";

/** After editing a workout: keep the change for this one, or for the program. */
export default function SaveSwapPrompt({
  open,
  sessionName,
  error,
  busy,
  onYes,
  onNo,
}: {
  open: boolean;
  sessionName: string;
  error?: string | null;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      title="Save plan changes?"
      confirmLabel="Save to program"
      cancelLabel="Just this session"
      busy={busy}
      onConfirm={onYes}
      onCancel={onNo}
    >
      <p className="break-words text-sm leading-relaxed text-neutral-400">
        Use these exercises, sets and reps for future {sessionName} sessions?
      </p>
      <InlineError>{error}</InlineError>
    </ConfirmDialog>
  );
}
