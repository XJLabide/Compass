"use client";

import { useEffect, useState } from "react";

import { InlineError } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";

type Props = {
  id: string;
  label: string;
  /** Canonical numeric value (e.g. grams of protein, lb/week gain). */
  value: number;
  /** Called with the parsed numeric value when the user commits (blur / Enter). */
  onCommit: (next: number) => void;
  /** Shown at the end of the label (e.g. "g", "lb/week"). */
  unit?: string;
  /** Minimum allowed value (inclusive). Defaults to 0. */
  min?: number;
  /** Maximum allowed value (inclusive). */
  max?: number;
  /** Decimal step. Defaults to 1. Use 0.1 for fractional inputs. */
  step?: number;
};

function format(value: number, step: number): string {
  // 0 is stored for "no target", so it reads better as an empty field.
  if (!Number.isFinite(value) || value === 0) return "";
  if (step >= 1) return String(Math.round(value));
  // Two decimals max for fractional steps.
  return String(Math.round(value * 100) / 100);
}

/**
 * Numeric target input. Commits on blur or Enter; rejects NaN and out-of-range
 * values by reverting to the last good value, and says what is allowed.
 */
export default function TargetInput({
  id,
  label,
  value,
  onCommit,
  unit,
  min = 0,
  max,
  step = 1,
}: Props) {
  const [draft, setDraft] = useState<string>(() => format(value, step));
  const [error, setError] = useState<string | null>(null);

  // Sync external value into the draft when it changes (e.g. after Firestore
  // write resolves). We only overwrite when the input is not currently focused
  // to avoid clobbering an in-progress edit — for that we compare against
  // document.activeElement at effect time.
  useEffect(() => {
    if (typeof document !== "undefined" && document.activeElement?.id === id) {
      return;
    }
    setDraft(format(value, step));
  }, [value, step, id]);

  const commit = () => {
    const parsed = Number(draft);
    setError(null);
    if (!Number.isFinite(parsed)) {
      setDraft(format(value, step));
      return;
    }
    if (parsed < min || (max !== undefined && parsed > max)) {
      setDraft(format(value, step));
      setError(
        max === undefined
          ? `Use ${min.toLocaleString()} or more.`
          : `Use a number from ${min.toLocaleString()} to ${max.toLocaleString()}.`,
      );
      return;
    }
    if (parsed === value) {
      // Still normalize formatting (e.g. "180.0" -> "180").
      setDraft(format(parsed, step));
      return;
    }
    onCommit(parsed);
  };

  return (
    <div className="min-w-0">
      <TextField
        id={id}
        label={label}
        unit={unit}
        type="number"
        // A decimal pad has no minus, which losing weight needs.
        inputMode={min < 0 ? "text" : "decimal"}
        placeholder="Not set"
        value={draft}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        className="tabular-nums"
      />
      <InlineError>{error}</InlineError>
    </div>
  );
}
