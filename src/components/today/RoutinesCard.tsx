"use client";

import { useMemo, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import clsx from "clsx";

import RoutinesTab from "@/components/todos/RoutinesTab";
import type { RoutineDoc, RoutineTimeBlock } from "@/lib/db/types";
import { groupRoutinesByBlock } from "@/lib/routines/helpers";
import type { DayBlock } from "@/lib/today/timeOfDay";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import CheckRow from "@/components/ui/CheckRow";
import Card, { InlineError } from "@/components/ui/Card";

type RoutineRow = { id: string; data: RoutineDoc };

/** Groups up to this long stay in one column. */
const MAX_UNSPLIT_ROWS = 6;

/** Matches the default time blocks and most names people give their own. */
const BLOCK_NAMES: Record<DayBlock, RegExp> = {
  morning: /morning|wak/i,
  midday: /midday|noon|lunch/i,
  evening: /evening|dinner/i,
  night: /night|bed/i,
};

export default function RoutinesCard({
  routines,
  timeBlocks,
  date,
  currentBlock,
  isPastDay,
  busyIds,
  error,
  onToggle,
  onManage,
  inColumns = false,
  starter,
}: {
  /** Active routines planned for the day on screen. */
  routines: RoutineRow[];
  timeBlocks: RoutineTimeBlock[];
  date: string;
  /** Shown first; null on a past day. */
  currentBlock: DayBlock | null;
  isPastDay: boolean;
  busyIds: ReadonlySet<string>;
  error: string | null;
  onToggle: (row: RoutineRow) => void;
  onManage: () => void;
  /** Set the groups side by side, for a card that spans the page. */
  inColumns?: boolean;
  /** Ways to add a first routine, while there are none. */
  starter?: ReactNode;
}) {
  const doneCount = routines.filter(({ data }) => data.done?.[date]).length;

  const groups = useMemo(() => {
    const filled = groupRoutinesByBlock(routines, timeBlocks).filter(
      (group) => group.routines.length > 0,
    );
    if (!currentBlock) return filled;
    const isCurrent = ({ block }: (typeof filled)[number]) =>
      BLOCK_NAMES[currentBlock].test(`${block.id} ${block.label}`);
    return [...filled.filter(isCurrent), ...filled.filter((group) => !isCurrent(group))];
  }, [routines, timeBlocks, currentBlock]);

  return (
    <Card
      id="routines"
      title="Routines"
      action={
        isPastDay ? null : (
          <button
            type="button"
            aria-label="Manage routines"
            onClick={onManage}
            className={CARD_BUTTON_CLASS}
          >
            Manage
          </button>
        )
      }
    >
      {routines.length === 0 ? (
        <p className="py-2 text-sm text-neutral-400">
          {isPastDay
            ? "No routines were planned."
            : starter
              ? "Small things you want to do most days. Tap to add."
              : "No routines planned today."}
        </p>
      ) : (
        <>
          <p className="text-sm tabular-nums text-neutral-400">
            {doneCount} of {routines.length} done
          </p>
          <div className={clsx("mt-3", inColumns ? "-mb-4 columns-2 gap-x-10 xl:columns-3" : "space-y-4")}>
            {groups.map(({ block, routines: rows }) => (
              <div
                key={block.id}
                className={clsx(
                  inColumns && "pb-4",
                  // A long group may continue in the next column.
                  inColumns && rows.length <= MAX_UNSPLIT_ROWS && "break-inside-avoid",
                )}
              >
                <h3 className="text-sm font-medium text-neutral-400">{block.label}</h3>
                <ul>
                  {rows.map((row) => (
                    <li key={row.id} className="break-inside-avoid">
                      <CheckRow
                        label={row.data.name}
                        checked={Boolean(row.data.done?.[date])}
                        busy={busyIds.has(row.id)}
                        onToggle={() => onToggle(row)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
      {starter ? <div className="mt-2">{starter}</div> : null}
      <InlineError>{error}</InlineError>
    </Card>
  );
}

/**
 * Rendered by the page, so it stays open when the card moves to fit a longer list.
 * Centred by the overlay rather than by a transform: the routine editor opens
 * its own fixed confirmation dialog, which a transformed parent would trap.
 */
export function ManageRoutinesDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 md:items-center md:p-4">
          <Dialog.Content
            aria-describedby={undefined}
            onEscapeKeyDown={(event) => {
              // Escape closes an open confirmation first, not both at once.
              if (document.getElementById("confirm-title")) event.preventDefault();
            }}
            className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-[#1b1b1e] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 focus:outline-none sm:p-6 md:rounded-2xl"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <Dialog.Title className="text-xl font-semibold text-white">
                Manage routines
              </Dialog.Title>
              <Dialog.Close
                aria-label="Close"
                className="flex h-11 w-11 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                <X className="h-5 w-5" />
              </Dialog.Close>
            </div>
            <RoutinesTab inDialog />
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
