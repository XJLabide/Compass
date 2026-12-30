"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import NumberStepper from "@/components/workout/NumberStepper";
import { InlineError } from "@/components/ui/Card";
import Choice from "@/components/ui/Choice";
import PageDialog, { PageDialogBody } from "@/components/ui/PageDialog";
import type { UnitSystem } from "@/lib/db/types";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useKeyboardInset } from "@/lib/ui/useKeyboardInset";
import { weightUnitLabel } from "@/lib/workout/units";
import {
  MAX_SETS_AT_ONCE,
  parseTyped,
  RPE_VALUES,
  steppedReps,
  steppedWeight,
  typedWeightKg,
  weightText,
} from "@/lib/workout/setInput";

/** A second tap this soon after logging is an accident, not another set. */
const DOUBLE_TAP_MS = 600;
const BIG_BUTTON_CLASS = `${SUBMIT_BUTTON_CLASS} !min-h-14 !px-3 !text-[17px]`;
const SIDE_BUTTON_CLASS = `${CARD_BUTTON_CLASS} !min-h-14 w-[4.625rem] !px-0`;

export interface NewSet {
  weightKg: number;
  reps: number;
  rpe?: number;
  setCount: number;
}

/**
 * Fixed under the thumb on phones, above the keyboard. A card on wide screens.
 */
export function Dock({ label, children }: { label: string; children: ReactNode }) {
  const keyboardInset = useKeyboardInset(true);
  return (
    <section
      aria-label={label}
      style={{ "--keyboard": `${keyboardInset}px` } as CSSProperties}
      className="fixed inset-x-0 bottom-[var(--keyboard)] z-40 space-y-3 rounded-t-[20px] border-t border-white/10 bg-[#1b1b1e] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:sticky md:bottom-4 md:rounded-2xl md:border-0 md:p-4 lg:static"
    >
      {children}
    </section>
  );
}

/** Weight, reps and the button that logs them. Give it a new `key` for each set. */
export function LogForm({
  unitSystem,
  setNumber,
  suggestedKg,
  suggestedReps,
  aim,
  onLog,
}: {
  unitSystem: UnitSystem;
  setNumber: number;
  /** From the set before, or the best one last time. */
  suggestedKg?: number;
  suggestedReps?: number;
  /** Planned reps, such as "8–12". */
  aim?: string;
  onLog: (set: NewSet) => Promise<void>;
}) {
  // Null until changed, so a suggestion that loads late never replaces typing.
  const [typedWeight, setWeight] = useState<string | null>(null);
  const [typedReps, setReps] = useState<string | null>(null);
  const weight =
    typedWeight ?? (suggestedKg === undefined ? "" : weightText(suggestedKg, unitSystem));
  const reps = typedReps ?? (suggestedReps ? String(suggestedReps) : "");
  const [rpe, setRpe] = useState<number | undefined>(undefined);
  const [setCount, setSetCount] = useState(1);
  const [picking, setPicking] = useState<"rpe" | "count" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const weightRef = useRef<HTMLInputElement>(null);
  const repsRef = useRef<HTMLInputElement>(null);

  const log = async () => {
    const weightKg = typedWeightKg(weight, unitSystem, suggestedKg);
    const repCount = Math.floor(parseTyped(reps) ?? 0);
    if (weightKg === null) {
      setError("Enter the weight. Use 0 for bodyweight.");
      weightRef.current?.focus();
      return;
    }
    if (repCount < 1) {
      setError("Enter the reps you did.");
      repsRef.current?.focus();
      return;
    }
    setError(null);
    try {
      await onLog({ weightKg, reps: repCount, rpe, setCount });
    } catch (cause) {
      console.error("Logging the set failed", cause);
      setError("Couldn't save that set. Try again.");
    }
  };

  return (
    <>
      <InlineError>{error}</InlineError>
      <div className="flex gap-2.5">
        <NumberStepper
          id="log-weight"
          label="Weight"
          hint={weightUnitLabel(unitSystem)}
          value={weight}
          allowDecimals
          inputRef={weightRef}
          onChange={setWeight}
          onStep={(direction) => setWeight(steppedWeight(weight, direction, unitSystem))}
        />
        <NumberStepper
          id="log-reps"
          label="Reps"
          hint={aim ? `aim ${aim}` : undefined}
          value={reps}
          inputRef={repsRef}
          onChange={setReps}
          onStep={(direction) => setReps(steppedReps(reps, direction))}
        />
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          aria-label={rpe ? `RPE ${rpe}, change` : "Add RPE, how hard it was"}
          onClick={() => setPicking("rpe")}
          className={SIDE_BUTTON_CLASS}
        >
          {rpe ? `RPE ${rpe}` : "RPE"}
        </button>
        <button
          type="button"
          aria-label={`Log ${setCount === 1 ? "1 set" : `${setCount} sets`} at once, change`}
          onClick={() => setPicking("count")}
          className={SIDE_BUTTON_CLASS}
        >
          {setCount === 1 ? "1 set" : `${setCount} sets`}
        </button>
        <LogButton onPress={() => void log()}>
          {setCount === 1
            ? `Log set ${setNumber}`
            : `Log sets ${setNumber}–${setNumber + setCount - 1}`}
        </LogButton>
      </div>

      <PageDialog
        open={picking !== null}
        onOpenChange={(open) => {
          if (!open) setPicking(null);
        }}
        title={picking === "count" ? "Log the same set again" : "How hard was it?"}
        description={
          picking === "count"
            ? "For sets you already did with the same weight and reps."
            : "RPE, from 1 very easy to 10 nothing left. Optional."
        }
      >
        <PageDialogBody>
          <div className="grid grid-cols-5 gap-2 pt-1">
            {(picking === "count"
              ? Array.from({ length: MAX_SETS_AT_ONCE }, (_, index) => index + 1)
              : RPE_VALUES
            ).map((number) => (
              <Choice
                key={number}
                selected={number === (picking === "count" ? setCount : rpe)}
                onClick={() => {
                  if (picking === "count") setSetCount(number);
                  else setRpe(number);
                  setPicking(null);
                }}
                className="min-h-14 rounded-2xl px-0 text-xl"
              >
                {number}
              </Choice>
            ))}
          </div>
          {picking === "rpe" ? (
            <button
              type="button"
              onClick={() => {
                setRpe(undefined);
                setPicking(null);
              }}
              className={`${CARD_BUTTON_CLASS} mt-4 w-full`}
            >
              Leave it out
            </button>
          ) : null}
        </PageDialogBody>
      </PageDialog>
    </>
  );
}

let lastLogAt = 0;

/** Outlives each set's form, so a double tap cannot log the next set too. */
function LogButton({ onPress, children }: { onPress: () => void; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  // Each set brings a new form, so keep a keyboard or screen reader in place.
  useEffect(() => {
    const isAfterLog = Date.now() - lastLogAt < 2_000;
    if (isAfterLog && document.activeElement === document.body) {
      ref.current?.focus({ preventScroll: true });
    }
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      onClick={() => {
        if (Date.now() - lastLogAt < DOUBLE_TAP_MS) return;
        lastLogAt = Date.now();
        onPress();
      }}
      className={`${BIG_BUTTON_CLASS} min-w-0 flex-1`}
    >
      {children}
    </button>
  );
}

/** What to do once an exercise, or the whole plan, is done. */
export function DoneActions({
  message,
  action,
  busy = false,
  onAction,
  onOneMore,
}: {
  message: string;
  action: string;
  busy?: boolean;
  onAction: () => void;
  onOneMore: () => void;
}) {
  return (
    <>
      <p role="status" className="line-clamp-2 break-words font-medium text-emerald-300">
        {message}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={onAction}
        className={`${BIG_BUTTON_CLASS} w-full`}
      >
        {action}
      </button>
      <button type="button" onClick={onOneMore} className={`${CARD_BUTTON_CLASS} w-full`}>
        One more set
      </button>
    </>
  );
}
