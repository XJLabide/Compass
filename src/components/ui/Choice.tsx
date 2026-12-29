import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** A pill that sets a value. Use `PageTabs` to change what a page shows. */
export default function Choice({
  label,
  selected,
  onClick,
  className,
  children,
}: {
  /** Accessible name, when the text shown is too short to be one. */
  label?: string;
  selected: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "min-h-11 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
        selected
          ? "bg-accent text-neutral-950"
          : "bg-[#303034] text-neutral-200 hover:bg-[#3a3a3f]",
        className,
      )}
    >
      {children}
    </button>
  );
}
