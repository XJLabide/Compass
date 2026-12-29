"use client";

import {
  useMemo,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

import type { DailyPriority, LocalDate } from "@/lib/db/types";
import {
  MAX_PRIORITIES,
  addPriority,
  type GoalRow,
  type SuggestionGroup,
} from "@/lib/today/priorities";
import {
  BLUE_HERO_BACKGROUND_STYLE,
  BLUE_HERO_CARD_CLASS,
  BLUE_PRIMARY_BUTTON_CLASS,
} from "@/lib/ui/heroStyles";
import PriorityChooser, {
  usePrioritiesDraft,
  type PrioritiesDraft,
} from "./PriorityChooser";

/** What has been chosen and typed but not started with yet. */
export interface MorningDraft {
  priorities: PrioritiesDraft;
  text: string;
}

export const EMPTY_MORNING_DRAFT: MorningDraft = { priorities: null, text: "" };

/** The first thing on Today before the day starts: choose what matters, then start. */
export default function MorningStep({
  stored,
  draft,
  onDraftChange,
  suggest,
  goals,
  today,
  saving,
  error,
  onStart,
  pinStart,
  children,
}: {
  /** Priorities already saved for the day, such as ones carried over. */
  stored: DailyPriority[];
  /** Held by the page, which mounts this in a different place on wide screens. */
  draft: MorningDraft;
  onDraftChange: Dispatch<SetStateAction<MorningDraft>>;
  suggest: (current: DailyPriority[]) => SuggestionGroup[];
  goals: readonly GoalRow[];
  today: LocalDate;
  saving: boolean;
  error: string | null;
  /** `priorities` is undefined when nothing changed, so stored ones are left alone. */
  onStart: (priorities?: DailyPriority[]) => void;
  /** On phones the start button stays in reach above the tab bar. */
  pinStart: boolean;
  /** The rest of a phone page, which the pinned button scrolls over. */
  children?: ReactNode;
}) {
  const [priorities, setPriorities] = usePrioritiesDraft(stored, [
    draft.priorities,
    (next) => onDraftChange((current) => ({ ...current, priorities: next })),
  ]);
  const { text } = draft;
  const suggestions = useMemo(() => suggest(priorities), [suggest, priorities]);

  const start = () => {
    const chosen = addPriority(priorities, { title: text });
    onStart(chosen === stored ? undefined : chosen);
  };

  const errorMessage = error ? (
    <p role="alert" className="mt-3 text-sm text-rose-200">
      {error}
    </p>
  ) : null;
  const count = (
    <span className="whitespace-nowrap text-sm tabular-nums text-[#c1d2da]">
      {priorities.length} of {MAX_PRIORITIES} chosen
    </span>
  );
  const startButton = (
    <button
      type="button"
      onClick={start}
      disabled={saving}
      className={`${BLUE_PRIMARY_BUTTON_CLASS} whitespace-nowrap`}
    >
      {saving ? "Starting..." : "Start my day"}
    </button>
  );

  return (
    <>
      <section
        aria-labelledby="morning-step-heading"
        style={BLUE_HERO_BACKGROUND_STYLE}
        className={BLUE_HERO_CARD_CLASS}
      >
        <h2
          id="morning-step-heading"
          className="text-[26px] font-semibold leading-tight tracking-tight"
        >
          What matters most today?
        </h2>
        <p className="mb-5 mt-2 text-sm text-[#c1d2da]">
          Choose up to three, most important first.
        </p>
        <PriorityChooser
          tone="block"
          priorities={priorities}
          onChange={setPriorities}
          text={text}
          onTextChange={(next) =>
            onDraftChange((current) => ({ ...current, text: next }))
          }
          suggestions={suggestions}
          goals={goals}
          today={today}
        />
        {pinStart ? null : (
          <>
            <div className="mt-6 flex items-center gap-4">
              {startButton}
              {count}
            </div>
            {errorMessage}
          </>
        )}
      </section>
      {children}
      {pinStart ? (
        // On tablets, level with the quick capture button and clear of it on the right.
        <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.25rem)] z-20 md:bottom-6 md:mr-14">
          <div className="rounded-[28px] bg-[#0e2b3c] p-1.5 pl-4 shadow-lg shadow-black/50 ring-1 ring-white/15">
            <div className="flex items-center justify-between gap-2">
              {count}
              {startButton}
            </div>
            {errorMessage ? <div className="pb-2 pr-3">{errorMessage}</div> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
