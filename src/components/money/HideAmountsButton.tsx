import { Eye, EyeOff } from "lucide-react";

import { SOLID_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { cn } from "@/lib/utils";

/** Masks every amount, for looking at money where others can see the screen. */
export default function HideAmountsButton({
  hidden,
  onToggle,
}: {
  hidden: boolean;
  onToggle: () => void;
}) {
  const Icon = hidden ? EyeOff : Eye;
  const label = hidden ? "Show amounts" : "Hide amounts";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      className={cn(SOLID_BUTTON_CLASS, "w-11 px-0 sm:w-auto sm:px-5")}
    >
      <Icon
        aria-hidden="true"
        className={cn("h-5 w-5 sm:h-4 sm:w-4", hidden && "text-amber-200")}
      />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
