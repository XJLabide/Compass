"use client";

import { useEffect, useMemo, useState } from "react";

import type { DailyPriority, LocalDate } from "@/lib/db/types";
import {
  addPriority,
  type GoalRow,
  type SuggestionGroup,
} from "@/lib/today/priorities";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import PriorityChooser, { usePrioritiesDraft } from "./PriorityChooser";
import { InlineError } from "@/components/ui/Card";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";

interface EditorProps {
  priorities: DailyPriority[];
  suggest: (current: DailyPriority[]) => SuggestionGroup[];
  goals: readonly GoalRow[];
  today: LocalDate;
  saving: boolean;
  error: string | null;
  /** `opened` is the saved list that `edited` was based on. */
  onSave: (edited: DailyPriority[], opened: DailyPriority[]) => void;
  onDirtyChange: (dirty: boolean) => void;
}

export default function EditPrioritiesDialog({
  open,
  onOpenChange,
  ...editor
}: EditorProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <PageDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Choose priorities"
      description="Up to three, most important first."
    >
      <Editor {...editor} />
    </PageDialog>
  );
}

function Editor({ priorities, suggest, goals, today, saving, error, onSave, onDirtyChange }: EditorProps) {
  const [draft, setDraft] = usePrioritiesDraft(priorities);
  const [text, setText] = useState("");
  const suggestions = useMemo(() => suggest(draft), [suggest, draft]);
  const isDirty =
    text.trim() !== "" || JSON.stringify(draft) !== JSON.stringify(priorities);
  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);

  return (
    <>
      <PageDialogBody>
        <PriorityChooser
          tone="dialog"
          priorities={draft}
          onChange={setDraft}
          text={text}
          onTextChange={setText}
          suggestions={suggestions}
          goals={goals}
          today={today}
        />
      </PageDialogBody>
      <PageDialogFooter>
        <button
          type="button"
          disabled={saving}
          onClick={() => onSave(addPriority(draft, { title: text }), priorities)}
          className={`${SUBMIT_BUTTON_CLASS} w-full`}
        >
          {saving ? "Saving..." : "Save priorities"}
        </button>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
    </>
  );
}
