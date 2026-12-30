import { Pencil } from "lucide-react";

import type { LoggedSet, UnitSystem } from "@/lib/db/types";
import { setText } from "@/lib/workout/setInput";

const ROW_CLASS = "flex min-h-12 w-full items-center gap-3 text-left";

/** Sets in order. They open for changes only where `onEdit` is given. */
export default function SetList({
  sets,
  unitSystem,
  waiting,
  waitingLabel = "Waiting to sync",
  onEdit,
}: {
  sets: LoggedSet[];
  unitSystem: UnitSystem;
  /** Client ids of sets that are only on this device. */
  waiting?: ReadonlySet<string>;
  waitingLabel?: string;
  onEdit?: (set: LoggedSet, number: number) => void;
}) {
  return (
    <ol className="divide-y divide-white/10">
      {sets.map((set, index) => {
        const isWaiting = Boolean(set.clientId && waiting?.has(set.clientId));
        const content = (
          <>
            <span className="w-11 shrink-0 text-sm text-neutral-400">Set {index + 1}</span>
            <span className="min-w-0 flex-1 font-semibold tabular-nums text-neutral-100">
              {setText(set, unitSystem)}
            </span>
            {isWaiting ? (
              <span className="text-right text-sm text-amber-200">{waitingLabel}</span>
            ) : (
              <span className="text-right text-sm text-neutral-400">
                {set.isPR ? <span className="block text-amber-300">New record</span> : null}
                {set.rpe ? `RPE ${set.rpe}` : null}
              </span>
            )}
          </>
        );
        return (
          <li key={set.clientId ?? set.order}>
            {onEdit && !isWaiting ? (
              <button
                type="button"
                onClick={() => onEdit(set, index + 1)}
                className={`${ROW_CLASS} -mx-2 w-[calc(100%+1rem)] rounded-lg px-2 transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent`}
              >
                {content}
                <Pencil aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
                <span className="sr-only">Change it</span>
              </button>
            ) : (
              <div className={ROW_CLASS}>{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
