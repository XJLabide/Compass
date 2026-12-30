"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";
import clsx from "clsx";
import { onSnapshot, type QuerySnapshot } from "firebase/firestore";

import type { Exercise, PlannedExercise } from "@/lib/db/types";
import { EXERCISE_MASTER } from "@/lib/data/exerciseMaster";
import { exercisesPath } from "@/lib/db/paths";
import { useAuth } from "@/lib/auth/useAuth";
import { pushRecent } from "@/lib/workout/recentExercises";
import { InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { FIELD_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import ExerciseSwapPicker, { buildPickerPool } from "./ExerciseSwapPicker";

/**
 * Swap performed during this edit session, surfaced to the parent so it can
 * prompt "save this swap to the program?".
 *
 * `sessionId` is the preferred match key for `applyProgramSwap` — it survives
 * the user renaming the session between the swap and the prompt. `sessionName`
 * remains for display + as a legacy fallback for sessions whose id has drifted
 * (e.g. ad-hoc / freeform sessions started without a programSessionId).
 */
export interface PlannedExerciseSwap {
  fromId: string;
  toId: string;
  /** Stable program session id (matches `ProgramSession.id`). May be empty for ad-hoc sessions. */
  sessionId: string;
  /** The session name we're editing (e.g. "Upper A"). Used for display + legacy fallback. */
  sessionName: string;
}

export interface EditPlannedExercisesDialogProps {
  open: boolean;
  title: string;
  /** Display name of the session being edited (for the "save swap?" prompt). */
  sessionName: string;
  /** Program session id — captured at swap time so applyProgramSwap can match
   *  on id even if the user renames the session later. Empty for ad-hoc. */
  sessionId?: string;
  initial: PlannedExercise[];
  /**
   * Mid-session only: exercises with logged sets. Used to confirm before
   * a destructive swap/remove that would orphan those sets.
   */
  loggedExerciseIds?: Set<string>;
  onSave: (next: PlannedExercise[], swaps: PlannedExerciseSwap[]) => void;
  /** Why the last save failed, for a parent that keeps this open until it is saved. */
  error?: string | null;
  onCancel: () => void;
}

type Draft = PlannedExercise;
type PoolEntry = ReturnType<typeof buildPickerPool>[number];

/** Re-number `order` sequentially from 0. */
function renumber(list: Draft[]): Draft[] {
  return list.map((p, i) => ({ ...p, order: i }));
}

/** Format a rep range for the single-input field. */
function formatReps(low: number, high: number): string {
  if (low === high) return String(low);
  return `${low}-${high}`;
}

/** Parse a reps string ("8" or "8-12"). Returns null if it doesn't conform. */
function parseReps(value: string): { low: number; high: number } | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const range = /^(\d+)\s*-\s*(\d+)$/.exec(trimmed);
  if (range) {
    const low = Number(range[1]);
    const high = Number(range[2]);
    if (Number.isFinite(low) && Number.isFinite(high)) {
      return { low, high };
    }
    return null;
  }
  const single = /^(\d+)$/.exec(trimmed);
  if (single) {
    const n = Number(single[1]);
    if (Number.isFinite(n)) return { low: n, high: n };
  }
  return null;
}

/** Per-row validation. */
function validateRow(d: Draft, repsText: string): string | null {
  if (!d.name || d.name.trim().length === 0) return "Name is required.";
  if (!Number.isFinite(d.targetSets) || d.targetSets < 1) {
    return "Sets must be at least 1.";
  }
  const parsed = parseReps(repsText);
  if (!parsed) return "Reps must be a number or range like 8-12.";
  if (parsed.low < 1) return "Reps must be at least 1.";
  if (parsed.low > parsed.high) return "Low reps can't exceed high reps.";
  return null;
}

export default function EditPlannedExercisesDialog({
  open,
  title,
  sessionName,
  sessionId,
  initial,
  loggedExerciseIds,
  onSave,
  error,
  onCancel,
}: EditPlannedExercisesDialogProps) {
  const { user } = useAuth();

  // Local draft state — only committed on Save.
  const [draft, setDraft] = useState<Draft[]>(() =>
    renumber([...initial].sort((a, b) => a.order - b.order)),
  );

  // Per-row reps text. Index-aligned with `draft`. Kept separate so a partial/
  // invalid mid-edit input ("8-") doesn't immediately clobber the numbers.
  const [repsText, setRepsText] = useState<string[]>(() =>
    [...initial]
      .sort((a, b) => a.order - b.order)
      .map((d) => formatReps(d.repRangeLow, d.repRangeHigh)),
  );

  // Notes-row open state: undefined = derive from notes being non-empty.
  // Once the user explicitly opens, we keep it open even if they clear the
  // text mid-edit.
  const [notesOpenForIndex, setNotesOpenForIndex] = useState<Set<number>>(
    () => new Set(),
  );

  // Track swaps performed during this edit. Multiple swaps to the same slot
  // collapse to a single "fromId → final toId" entry (the original-from is
  // preserved so the program update can find the right exercise).
  const [swaps, setSwaps] = useState<PlannedExerciseSwap[]>([]);

  // Picker state — null = closed; { mode: "swap", index } or { mode: "add" }.
  const [picker, setPicker] = useState<
    | { mode: "swap"; index: number }
    | { mode: "add" }
    | null
  >(null);

  // Confirm dialog for destructive actions on logged exercises.
  const [confirm, setConfirm] = useState<
    | { kind: "remove"; index: number; name: string }
    | {
        kind: "swap";
        index: number;
        newId: string;
        /** Captured at swap time so we don't re-lookup after the snapshot may
         *  have changed. Carries the picker's display name through the
         *  destructive-action confirm dialog. */
        newNameHint?: string;
        oldName: string;
        newName: string;
      }
    | null
  >(null);

  // Subscribe to the user's exercise collection so the picker pool reflects
  // user-created exercises immediately (the picker writes to it on "Create
  // custom" and we want the new doc to appear as soon as it's flushed).
  const [userExercises, setUserExercises] = useState<
    ReadonlyArray<{ id: string; ex: Exercise }>
  >([]);
  useEffect(() => {
    if (!open || !user?.uid) return;
    const unsub = onSnapshot(
      exercisesPath(user.uid),
      (snap: QuerySnapshot<Exercise>) => {
        setUserExercises(snap.docs.map((d) => ({ id: d.id, ex: d.data() })));
      },
    );
    return () => unsub();
  }, [open, user?.uid]);

  const pickerPool: PoolEntry[] = useMemo(() => {
    if (userExercises.length === 0) {
      // Fall back to seeded master only.
      return buildPickerPool([]);
    }
    return buildPickerPool(userExercises);
  }, [userExercises]);

  /** Resolve a display name from the picker pool (with EXERCISE_MASTER fallback). */
  function nameForExerciseId(id: string): string {
    const fromPool = pickerPool.find((e) => e.id === id);
    if (fromPool) return fromPool.name;
    const fromMaster = EXERCISE_MASTER.find((e) => e.id === id);
    return fromMaster?.name ?? id;
  }

  // Form-level error banner shown when save is blocked.
  const [saveError, setSaveError] = useState<string | null>(null);

  // Track the last `initial` reference we reset against so we can detect when
  // the parent swapped in a new array while the dialog stayed open (e.g. the
  // user navigated between sessions without closing the editor). Without this
  // guard, the original effect was hard-pinned to `[open]` and would miss the
  // change, leaving stale state in the dialog.
  const lastInitialRef = useRef<PlannedExercise[] | null>(null);

  useEffect(() => {
    // Reset when the dialog opens OR the `initial` array reference changes
    // while it's already open. We compare by reference identity — the parent
    // passes a stable array (either `slot.exercises` or `pendingOverride`)
    // and only swaps it when the underlying source actually changed.
    if (!open) {
      // Clear the ref so the next open re-runs the reset even if `initial`
      // happens to be the same reference as last time.
      lastInitialRef.current = null;
      return;
    }
    if (lastInitialRef.current === initial) return;
    lastInitialRef.current = initial;

    const sorted = [...initial].sort((a, b) => a.order - b.order);
    setDraft(renumber(sorted));
    setRepsText(sorted.map((d) => formatReps(d.repRangeLow, d.repRangeHigh)));
    setNotesOpenForIndex(
      new Set(
        sorted
          .map((d, i) => (d.notes && d.notes.length > 0 ? i : -1))
          .filter((i) => i >= 0),
      ),
    );
    setSwaps([]);
    setPicker(null);
    setConfirm(null);
    setSaveError(null);
  }, [open, initial]);

  const draftIds = useMemo(() => draft.map((d) => d.exerciseId), [draft]);

  // Sensors — short delay on touch so tapping inputs doesn't start a drag,
  // small distance threshold on pointer so a click on the handle still
  // registers as a click rather than a drag.
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  // Per-row validation errors, recomputed each render. Cheap (typically < 10
  // rows) and keeps the inline error messages in sync with the inputs.
  const rowErrors = useMemo(
    () => draft.map((d, i) => validateRow(d, repsText[i] ?? "")),
    [draft, repsText],
  );

  // ---------------------------------------------------------------------------
  // Mutators
  // ---------------------------------------------------------------------------

  function updateSets(index: number, value: number) {
    setDraft((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        targetSets: Math.max(0, Math.min(20, Math.round(value) || 0)),
      };
      return next;
    });
  }

  function updateRepsText(index: number, value: string) {
    setRepsText((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
    // Also update the numeric fields when the text parses cleanly, so the
    // committed draft stays in sync. If it doesn't parse, leave the numbers
    // alone; validation will block save.
    const parsed = parseReps(value);
    if (parsed) {
      setDraft((prev) => {
        const next = [...prev];
        next[index] = {
          ...next[index],
          repRangeLow: parsed.low,
          repRangeHigh: parsed.high,
        };
        return next;
      });
    }
  }

  function updateNotes(index: number, value: string) {
    const trimmed = value.slice(0, 500);
    setDraft((prev) => {
      const next = [...prev];
      // Leave an empty note out: Firestore refuses to save undefined.
      const { notes: _old, ...rest } = next[index];
      next[index] = trimmed.length === 0 ? rest : { ...rest, notes: trimmed };
      return next;
    });
  }

  function openNotes(index: number) {
    setNotesOpenForIndex((prev) => {
      const next = new Set(prev);
      next.add(index);
      return next;
    });
  }

  function removeAt(index: number) {
    setDraft((prev) => renumber(prev.filter((_, i) => i !== index)));
    setRepsText((prev) => prev.filter((_, i) => i !== index));
    setNotesOpenForIndex((prev) => {
      const next = new Set<number>();
      prev.forEach((i) => {
        if (i < index) next.add(i);
        else if (i > index) next.add(i - 1);
      });
      return next;
    });
  }

  function requestRemove(index: number) {
    const ex = draft[index];
    if (loggedExerciseIds?.has(ex.exerciseId)) {
      setConfirm({ kind: "remove", index, name: ex.name });
      return;
    }
    removeAt(index);
  }

  /** Apply a swap to draft + track it in the swaps array. */
  function applySwap(index: number, newId: string, nameHint?: string) {
    const original = draft[index];
    const fromId = original.exerciseId;
    if (fromId === newId) return;
    // Prefer the name the picker supplied (it always knows it locally,
    // including for freshly-created custom exercises that may not be in the
    // pool snapshot yet). Fall back to the pool lookup.
    const newName = nameHint ?? nameForExerciseId(newId);
    pushRecent(newId);
    setDraft((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], exerciseId: newId, name: newName };
      return next;
    });
    setSwaps((prev) => {
      // Collapse repeat swaps on the same original slot.
      const filtered = prev.filter((s) => s.fromId !== fromId);
      // Avoid recording a swap that ends up back at the original id elsewhere
      // (e.g. user swapped A→B→A — net zero, skip the prompt).
      if (newId === fromId) return filtered;
      return [
        ...filtered,
        { fromId, toId: newId, sessionId: sessionId ?? "", sessionName },
      ];
    });
  }

  function requestSwap(index: number, newId: string, nameHint?: string) {
    const original = draft[index];
    if (original.exerciseId === newId) {
      setPicker(null);
      return;
    }
    if (loggedExerciseIds?.has(original.exerciseId)) {
      setConfirm({
        kind: "swap",
        index,
        newId,
        newNameHint: nameHint,
        oldName: original.name,
        newName: nameHint ?? nameForExerciseId(newId),
      });
      setPicker(null);
      return;
    }
    applySwap(index, newId, nameHint);
    setPicker(null);
  }

  function addExercise(newId: string, nameHint?: string) {
    const newName = nameHint ?? nameForExerciseId(newId);
    pushRecent(newId);
    setDraft((prev) => {
      const next: Draft = {
        exerciseId: newId,
        name: newName,
        targetSets: 3,
        repRangeLow: 8,
        repRangeHigh: 12,
        order: prev.length,
      };
      return renumber([...prev, next]);
    });
    setRepsText((prev) => [...prev, formatReps(8, 12)]);
    setPicker(null);
  }

  function handlePick(newId: string, name?: string) {
    if (!picker) return;
    if (picker.mode === "swap") {
      requestSwap(picker.index, newId, name);
      return;
    }
    addExercise(newId, name);
  }

  function handleConfirm() {
    if (!confirm) return;
    if (confirm.kind === "remove") {
      removeAt(confirm.index);
    } else {
      applySwap(confirm.index, confirm.newId, confirm.newNameHint);
    }
    setConfirm(null);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setDraft((prev) => {
      const oldIndex = prev.findIndex((d) => rowId(d, prev) === active.id);
      const newIndex = prev.findIndex((d) => rowId(d, prev) === over.id);
      if (oldIndex < 0 || newIndex < 0) return prev;
      // Reorder both draft + repsText + notesOpen in lock-step.
      const movedDraft = arrayMove(prev, oldIndex, newIndex);
      setRepsText((rt) => arrayMove(rt, oldIndex, newIndex));
      setNotesOpenForIndex((set) => {
        const arr = Array.from({ length: prev.length }, (_, i) => set.has(i));
        const moved = arrayMove(arr, oldIndex, newIndex);
        const out = new Set<number>();
        moved.forEach((flag, i) => {
          if (flag) out.add(i);
        });
        return out;
      });
      return renumber(movedDraft);
    });
  }

  function handleSave() {
    // Validate every row before committing.
    const errors = draft.map((d, i) => validateRow(d, repsText[i] ?? ""));
    const hasError = errors.some((e) => e !== null);
    if (hasError) {
      setSaveError("Fix errors before saving.");
      return;
    }
    setSaveError(null);
    onSave(renumber(draft), swaps);
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  // Build stable ids for sortable rows. We use exerciseId + index because the
  // same exerciseId can appear twice if the user temporarily has duplicates
  // mid-edit (unlikely, but the picker excludes dupes so usually only one).
  const ids = draft.map((d, i) => rowId(d, draft, i));

  return (
    <>
      <PageDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) onCancel();
        }}
        title={title}
        description="Tap a name to swap it. Drag the handle to reorder."
      >
        <PageDialogBody>
          {draft.length === 0 ? (
            <p className="py-2 text-sm text-neutral-400">No exercises in this session yet.</p>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                <ul className="divide-y divide-white/10">
                  {draft.map((ex, i) => {
                    const showsNotes = notesOpenForIndex.has(i) || Boolean(ex.notes);
                    return (
                      <SortableRow
                        key={ids[i]}
                        id={ids[i]}
                        name={ex.name}
                        onRemove={() => requestRemove(i)}
                      >
                        <button
                          type="button"
                          onClick={() => setPicker({ mode: "swap", index: i })}
                          aria-label={`Swap ${ex.name}`}
                          className="min-h-11 w-full rounded-lg text-left text-sm font-medium text-neutral-100 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                        >
                          <span className="line-clamp-2 break-words">{ex.name}</span>
                        </button>
                        {loggedExerciseIds?.has(ex.exerciseId) ? (
                          <p className="text-sm text-amber-200">Already logged this session</p>
                        ) : null}
                        <div className="mt-1 grid grid-cols-2 gap-3">
                          <div>
                            <label htmlFor={`sets-${i}`} className={FIELD_LABEL_CLASS}>
                              Sets
                            </label>
                            <input
                              id={`sets-${i}`}
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={20}
                              value={ex.targetSets}
                              onChange={(e) => updateSets(i, Number(e.target.value))}
                              className={clsx(FIELD_CLASS, "mt-1 h-11 tabular-nums")}
                            />
                          </div>
                          <div>
                            <label htmlFor={`reps-${i}`} className={FIELD_LABEL_CLASS}>
                              Reps
                            </label>
                            {/* A phone's number pad has no dash for "8-12". */}
                            <input
                              id={`reps-${i}`}
                              type="text"
                              autoComplete="off"
                              value={repsText[i] ?? ""}
                              onChange={(e) => updateRepsText(i, e.target.value)}
                              placeholder="8-12"
                              className={clsx(FIELD_CLASS, "mt-1 h-11 tabular-nums")}
                            />
                          </div>
                        </div>
                        {showsNotes ? (
                          <div className="mt-3">
                            <label htmlFor={`notes-${i}`} className={FIELD_LABEL_CLASS}>
                              Note
                              <span className="text-xs text-neutral-400">
                                {(ex.notes ?? "").length} of 500
                              </span>
                            </label>
                            <textarea
                              id={`notes-${i}`}
                              value={ex.notes ?? ""}
                              onChange={(e) => updateNotes(i, e.target.value)}
                              maxLength={500}
                              rows={2}
                              placeholder="e.g. tempo 3-1-1, drop set on last"
                              className={clsx(FIELD_CLASS, "mt-1 py-2")}
                            />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openNotes(i)}
                            className="mt-1 min-h-11 rounded-lg text-sm font-medium text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                          >
                            Add note
                          </button>
                        )}
                        <InlineError>{rowErrors[i]}</InlineError>
                      </SortableRow>
                    );
                  })}
                </ul>
              </SortableContext>
            </DndContext>
          )}
          <button
            type="button"
            onClick={() => setPicker({ mode: "add" })}
            className={`${CARD_BUTTON_CLASS} mt-3`}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            Add exercise
          </button>
        </PageDialogBody>
        <PageDialogFooter>
          <button type="button" onClick={handleSave} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
            Save
          </button>
          <InlineError>{saveError ?? error}</InlineError>
        </PageDialogFooter>
      </PageDialog>

      {/* Nested swap / add picker */}
      {user?.uid ? (
        <ExerciseSwapPicker
          open={!!picker}
          uid={user.uid}
          pool={pickerPool}
          forExerciseId={
            picker?.mode === "swap" ? draft[picker.index]?.exerciseId : undefined
          }
          excludeIds={picker?.mode === "add" ? draftIds : undefined}
          onPick={handlePick}
          onCancel={() => setPicker(null)}
        />
      ) : null}

      {/* Destructive-action confirm */}
      <ConfirmDialog
        open={!!confirm}
        title={
          confirm?.kind === "remove"
            ? `Remove ${confirm.name}?`
            : confirm?.kind === "swap"
              ? `Swap ${confirm.oldName} → ${confirm.newName}?`
              : ""
        }
        description={
          confirm
            ? "You've already logged sets for this exercise. The logged sets stay in your history, but the exercise won't be in the active plan anymore."
            : undefined
        }
        confirmLabel={confirm?.kind === "remove" ? "Remove" : "Swap"}
        tone="danger"
        onConfirm={handleConfirm}
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}

/**
 * One sortable row in the planned-exercise list. The drag handle (GripVertical)
 * is the *only* element wired to `attributes`/`listeners` so the rest of the
 * row (text inputs, swap button, trash button) stays clickable on touch.
 */
function SortableRow({
  id,
  name,
  onRemove,
  children,
}: {
  id: string;
  name: string;
  onRemove: () => void;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={clsx(
        "flex items-start gap-1 py-3",
        isDragging && "relative z-[5] rounded-lg bg-[#2a2a2e] shadow-lg",
      )}
    >
      {/* Drag handle: only this element gets the dnd listeners. */}
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Move ${name}`}
        className="-ml-3 inline-flex h-11 w-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white active:cursor-grabbing"
      >
        <GripVertical aria-hidden="true" className="h-5 w-5" />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${name}`}
        className="-mr-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />
      </button>
    </li>
  );
}

/** Stable sortable-id helper. Uses exerciseId + index for uniqueness. */
function rowId(d: Draft, list: Draft[], idx?: number): string {
  const i = typeof idx === "number" ? idx : list.indexOf(d);
  return `${d.exerciseId}::${i}`;
}
