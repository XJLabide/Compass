import type { ReactNode } from "react";

/** A list row with a line under its title and a value on the right. Opens what it is about. */
export default function DetailRow({
  title,
  detail,
  value,
  onOpen,
}: {
  title: string;
  detail: string;
  value: ReactNode;
  onOpen: () => void;
}) {
  return (
    <li className="py-0.5">
      <button
        type="button"
        onClick={onOpen}
        className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="min-w-0">
          <span className="line-clamp-2 break-words text-neutral-100">{title}</span>
          <span className="line-clamp-1 break-words text-neutral-400">{detail}</span>
        </span>
        <span className="shrink-0 tabular-nums text-neutral-100">{value}</span>
      </button>
    </li>
  );
}
