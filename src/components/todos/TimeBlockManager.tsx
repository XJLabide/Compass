"use client";

import { useState, type FormEvent } from "react";
import { serverTimestamp, updateDoc } from "firebase/firestore";
import {
  ArrowDown,
  ArrowUp,
  Dumbbell,
  List,
  Moon,
  Pencil,
  Plus,
  Sun,
  Sunrise,
  Sunset,
  Trash2,
} from "lucide-react";
import clsx from "clsx";

import { InlineError } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import RowMenu from "@/components/ui/RowMenu";
import { profilePath } from "@/lib/db/paths";
import type { RoutineTimeBlock } from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { FALLBACK_BLOCK_ID, generateBlockId } from "@/lib/routines/helpers";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

// ---------------------------------------------------------------------------
// Icon resolution — map string names to Lucide components
// ---------------------------------------------------------------------------

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Sunrise,
  Sun,
  Dumbbell,
  Sunset,
  Moon,
  List,
};

const AVAILABLE_ICONS = Object.keys(ICON_MAP);

function BlockIcon({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  const Icon = ICON_MAP[name] ?? List;
  return <Icon className={className} />;
}

/**
 * Editor for the times of day that routines are grouped by: add, rename,
 * reorder, pick an icon, delete. Nothing is stored until it is saved.
 */
export default function TimeBlockManager({
  open,
  onDismiss,
  ...editor
}: {
  open: boolean;
  uid: string;
  blocks: RoutineTimeBlock[];
  onDismiss: () => void;
}) {
  return (
    <PageDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onDismiss();
      }}
      title="Times of day"
      description="Routines in one you delete move to Anytime."
    >
      <Editor {...editor} onDismiss={onDismiss} />
    </PageDialog>
  );
}

const EMPTY_DRAFT = { label: "", icon: "List" };

function Editor({
  uid,
  blocks: savedBlocks,
  onDismiss,
}: {
  uid: string;
  blocks: RoutineTimeBlock[];
  onDismiss: () => void;
}) {
  const [blocks, setBlocks] = useState(() =>
    [...savedBlocks].sort((a, b) => a.order - b.order),
  );
  /** The one being renamed, or "new". */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDirty =
    blocks.length !== savedBlocks.length ||
    blocks.some(({ id, label, icon, order }) => {
      const saved = savedBlocks.find((block) => block.id === id);
      return (
        !saved || saved.label !== label || saved.icon !== icon || saved.order !== order
      );
    });

  const reorder = (next: RoutineTimeBlock[]) =>
    setBlocks(next.map((block, order) => ({ ...block, order })));

  const move = (index: number, direction: -1 | 1) => {
    const next = [...blocks];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    reorder(next);
  };

  const startEditing = (id: string, from: { label: string; icon: string }) => {
    setEditingId(id);
    setDraft({ label: from.label, icon: from.icon });
  };

  const applyDraft = (event: FormEvent) => {
    event.preventDefault();
    const label = draft.label.trim();
    if (!label) return;
    if (editingId === "new") {
      reorder([
        ...blocks,
        { id: generateBlockId(blocks), label, icon: draft.icon, order: blocks.length },
      ]);
    } else {
      setBlocks(
        blocks.map((block) =>
          block.id === editingId ? { ...block, label, icon: draft.icon } : block,
        ),
      );
    }
    setEditingId(null);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await waitForWriteAcknowledgement(
        updateDoc(profilePath(uid), {
          routineTimeBlocks: blocks,
          updatedAt: serverTimestamp(),
        }),
      );
      onDismiss();
    } catch {
      setError("Couldn't save your times of day. Try again.");
      setSaving(false);
    }
  };

  const draftForm = (
    <form onSubmit={applyDraft} className="space-y-4 py-3">
      <TextField
        id="time-of-day-name"
        label="Name"
        maxLength={50}
        autoFocus
        value={draft.label}
        onChange={(event) => setDraft({ ...draft, label: event.target.value })}
      />
      <div role="group" aria-label="Icon" className="flex flex-wrap gap-2">
        {AVAILABLE_ICONS.map((icon) => (
          <button
            key={icon}
            type="button"
            aria-label={icon}
            aria-pressed={icon === draft.icon}
            onClick={() => setDraft({ ...draft, icon })}
            className={clsx(
              "flex h-11 w-11 items-center justify-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
              icon === draft.icon
                ? "bg-accent text-neutral-950"
                : "bg-[#303034] text-neutral-200 hover:bg-[#3a3a3f]",
            )}
          >
            <BlockIcon name={icon} className="h-5 w-5" />
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={!draft.label.trim()} className={CARD_BUTTON_CLASS}>
          {editingId === "new" ? "Add" : "Done"}
        </button>
        <button
          type="button"
          onClick={() => setEditingId(null)}
          className={CARD_BUTTON_CLASS}
        >
          Cancel
        </button>
      </div>
    </form>
  );

  return (
    <>
      <PageDialogBody>
        <ul className="divide-y divide-white/10">
          {blocks.map((block, index) => (
            <li key={block.id}>
              {editingId === block.id ? (
                draftForm
              ) : (
                <div className="flex min-h-14 items-center gap-3">
                  <BlockIcon name={block.icon} className="h-5 w-5 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1 break-words text-sm text-neutral-100">
                    {block.label}
                  </span>
                  <RowMenu
                    name={block.label}
                    actions={[
                      {
                        label: "Edit",
                        Icon: Pencil,
                        onSelect: () => startEditing(block.id, block),
                        opensDialog: true,
                      },
                      {
                        label: "Move up",
                        Icon: ArrowUp,
                        onSelect: () => move(index, -1),
                        disabled: index === 0,
                      },
                      {
                        label: "Move down",
                        Icon: ArrowDown,
                        onSelect: () => move(index, 1),
                        disabled: index === blocks.length - 1,
                      },
                      {
                        label: "Delete",
                        Icon: Trash2,
                        onSelect: () => reorder(blocks.filter(({ id }) => id !== block.id)),
                        disabled: block.id === FALLBACK_BLOCK_ID,
                        danger: true,
                      },
                    ]}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
        {editingId === "new" ? (
          draftForm
        ) : (
          <button
            type="button"
            onClick={() => startEditing("new", EMPTY_DRAFT)}
            className={`${CARD_BUTTON_CLASS} mt-3`}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            Add a time of day
          </button>
        )}
      </PageDialogBody>
      <PageDialogFooter>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !isDirty || editingId !== null}
          className={`${SUBMIT_BUTTON_CLASS} w-full`}
        >
          {saving ? "Saving..." : "Save changes"}
        </button>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
    </>
  );
}

export { BlockIcon };
