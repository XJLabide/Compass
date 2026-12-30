import { Check } from "lucide-react";
import clsx from "clsx";

/** One of a few options that each need a sentence. Use `Choice` for short ones. */
export default function ChoiceCard({
  name,
  description,
  detail,
  selected,
  onClick,
}: {
  name: string;
  description: string;
  detail?: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={clsx(
        "flex w-full items-start gap-3 rounded-2xl border-2 bg-[#2a2a2e] p-4 text-left transition-colors hover:bg-[#303034] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
        selected ? "border-accent" : "border-transparent",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-white">{name}</span>
        <span className="mt-0.5 block text-sm text-neutral-200">{description}</span>
        {detail ? <span className="mt-1 block text-sm text-neutral-400">{detail}</span> : null}
      </span>
      <span
        aria-hidden="true"
        className={clsx(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2",
          selected ? "border-accent bg-accent text-neutral-950" : "border-neutral-400",
        )}
      >
        {selected ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
      </span>
    </button>
  );
}
