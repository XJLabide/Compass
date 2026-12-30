"use client";

import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import clsx from "clsx";

/** A full-width row that is one large checkbox, at least 44px high. */
export default function CheckRow({
  label,
  checked,
  busy = false,
  disabled = false,
  onToggle,
  detail,
  tone = "card",
  large = false,
  strikeWhenChecked = true,
}: {
  label: string;
  checked: boolean;
  busy?: boolean;
  disabled?: boolean;
  onToggle: () => void;
  detail?: ReactNode;
  tone?: "card" | "block";
  large?: boolean;
  /** Off when a tick means chosen, not finished. */
  strikeWhenChecked?: boolean;
}) {
  const detailId = useId();
  const onBlock = tone === "block";
  const isFinished = checked && strikeWhenChecked;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={detail ? detailId : undefined}
      aria-disabled={busy || disabled || undefined}
      onClick={() => {
        if (!busy && !disabled) onToggle();
      }}
      className={clsx(
        "-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors",
        "focus-visible:outline focus-visible:outline-2",
        onBlock
          ? "hover:bg-white/5 focus-visible:outline-white"
          : "hover:bg-[#242427] focus-visible:outline-accent",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <span
        aria-hidden="true"
        className={clsx(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
          large && "mt-1.5",
          checked
            ? onBlock
              ? "border-[#19c6ed] bg-[#19c6ed] text-[#001821]"
              : "border-emerald-400 bg-emerald-400 text-neutral-950"
            : onBlock
              ? "border-[#c1d2da]"
              : "border-neutral-400",
        )}
      >
        {checked ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0 flex-1 self-center">
        <span
          className={clsx(
            "line-clamp-2 break-words",
            large
              ? "text-[26px] font-semibold leading-tight tracking-tight"
              : onBlock
                ? "text-base font-medium"
                : "text-sm",
            isFinished && "line-through",
            onBlock
              ? isFinished
                ? "text-[#c1d2da]"
                : "text-white"
              : isFinished
                ? "text-neutral-400"
                : "text-neutral-100",
          )}
        >
          {label}
        </span>
        {detail ? (
          <span
            id={detailId}
            className={clsx(
              "mt-0.5 block text-sm",
              onBlock ? "text-[#c1d2da]" : "text-neutral-400",
            )}
          >
            {detail}
          </span>
        ) : null}
      </span>
    </button>
  );
}
