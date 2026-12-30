"use client";

import { useState, type FormEvent } from "react";

import { InlineError } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

export interface NameRequest {
  title: string;
  description: string;
  initial: string;
  maxLength: number;
  action: string;
  /** Resolves to false when it could not be saved. */
  onSave: (name: string) => Promise<boolean>;
}

/** Names the program or one of its workouts. */
export default function NameDialog({
  open,
  request,
  error,
  onClose,
}: {
  open: boolean;
  /** Kept while the dialog closes. */
  request: NameRequest | null;
  error: string | null;
  onClose: () => void;
}) {
  if (!request) return null;
  return (
    <PageDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={request.title}
      description={request.description}
    >
      <NameForm request={request} error={error} onClose={onClose} />
    </PageDialog>
  );
}

function NameForm({
  request: { initial, maxLength, action, onSave },
  error,
  onClose,
}: {
  request: NameRequest;
  error: string | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const clean = name.trim();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!clean || saving) return;
    setSaving(true);
    setFailed(false);
    if (await onSave(clean)) {
      onClose();
      return;
    }
    setSaving(false);
    setFailed(true);
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex min-h-0 flex-1 flex-col">
      <PageDialogBody>
        <TextField
          id="program-name-field"
          label="Name"
          autoFocus
          maxLength={maxLength}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </PageDialogBody>
      <PageDialogFooter>
        <button
          type="submit"
          disabled={!clean || saving}
          className={`${SUBMIT_BUTTON_CLASS} w-full`}
        >
          {saving ? "Saving..." : action}
        </button>
        <InlineError>{failed ? error : null}</InlineError>
      </PageDialogFooter>
    </form>
  );
}
