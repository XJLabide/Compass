"use client";

import clsx from "clsx";

import type { PriorityOutcome } from "@/lib/db/types";
import { OUTCOMES, OUTCOME_LABELS } from "@/lib/today/priorities";

/** How a priority went, as a radio group named after the priority. */
export default function OutcomeChoice({
  name,
  legend,
  value,
  disabled = false,
  onChange,
  tone = "dialog",
}: {
  name: string;
  legend: string;
  value: PriorityOutcome | undefined;
  disabled?: boolean;
  onChange: (outcome: PriorityOutcome) => void;
  tone?: "dialog" | "block";
}) {
  return (
    <fieldset>
      <legend className="break-words text-base font-medium text-white">{legend}</legend>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_1.5fr]">
        {OUTCOMES.map((outcome) => (
          <label
            key={outcome}
            className={clsx(
              "relative flex min-h-11 cursor-pointer items-center justify-center rounded-full px-2 text-center text-sm transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white",
              disabled && "cursor-wait",
              value === outcome
                ? "bg-accent font-medium text-neutral-950"
                : tone === "block"
                  ? "bg-white/10 text-white hover:bg-white/15"
                  : "bg-[#303034] text-neutral-200 hover:bg-[#414146]",
            )}
          >
            <input
              type="radio"
              name={name}
              value={outcome}
              checked={value === outcome}
              aria-disabled={disabled || undefined}
              onChange={() => {
                if (!disabled) onChange(outcome);
              }}
              className="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-full outline-none"
            />
            {OUTCOME_LABELS[outcome]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
