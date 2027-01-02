"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";

import { useDay } from "@/components/today/useTodayData";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import { InlineError } from "@/components/ui/Card";
import { BLOCK_FIELD_CLASS } from "@/components/ui/Field";
import type { SetupStep } from "@/lib/dashboard/setup";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { dailyPath, profilePath } from "@/lib/db/paths";
import { getFirebaseDb } from "@/lib/firebase";
import { addPriority, PRIORITY_TITLE_MAX_LENGTH, stagePriorities } from "@/lib/today/priorities";
import { BLUE_PRIMARY_BUTTON_CLASS, QUIET_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";
import { cn } from "@/lib/utils";

const ignore = () => {};

/** How far setup is, and its first step. In the streak's place until there is one. */
export default function SetupBlock({ uid, steps }: { uid: string; steps: SetupStep[] }) {
  const { hasActiveDay } = useActiveDay();
  const { busy, error, run } = useGuardedAction("Couldn't hide setup. Try again.");
  const doneCount = steps.filter(({ isDone }) => isDone).length;
  const hasPriority = steps.some(({ id, isDone }) => id === "priority" && isDone);
  const next = steps.find(({ isDone }) => !isDone);

  const hide = () =>
    void run("hide", () =>
      updateDoc(profilePath(uid), { setupHidden: true, updatedAt: serverTimestamp() }),
    );

  return (
    <Block labelledBy="setup-heading">
      <div className="flex h-full flex-col">
        <h2 id="setup-heading" className={BLOCK_STATEMENT_CLASS}>
          Set up your Compass
        </h2>
        <p className="mt-2 max-w-prose text-sm text-[#c1d2da]">
          Six short steps. Do them in any order, or skip the ones you don&apos;t need.
        </p>
        <div aria-hidden="true" className="mt-5 h-2 overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full rounded-full bg-[#63d3ed] transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${(doneCount / steps.length) * 100}%` }}
          />
        </div>
        <p className="mt-2 text-sm tabular-nums text-[#c1d2da]">
          {doneCount} of {steps.length} done
        </p>

        <div className="mt-5 lg:mt-auto lg:pt-6">
          {!hasPriority ? (
            <FirstPriority uid={uid} />
          ) : (
            <>
              <p className="text-sm font-medium">
                {hasActiveDay ? "Next" : "Today's list has its first item"}
              </p>
              <Link
                // The other steps are easier to log once a day is in progress.
                href={hasActiveDay && next ? next.href : "/today"}
                className={`${BLUE_PRIMARY_BUTTON_CLASS} mt-2`}
              >
                {hasActiveDay && next ? next.label : "Start your day"}
              </Link>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={hide}
          aria-disabled={busy.has("hide") || undefined}
          className={`${QUIET_BUTTON_CLASS} mt-4 self-start`}
        >
          Hide setup
        </button>
        <InlineError>{error}</InlineError>
      </div>
    </Block>
  );
}

/** Puts one thing on today's list. The day itself still starts on Today. */
function FirstPriority({ uid }: { uid: string }) {
  const { activeDate: today, hasActiveDay } = useActiveDay();
  const day = useDay(`${uid}/daily/${today}`, () => dailyPath(uid, today), ignore);
  const [title, setTitle] = useState("");
  const { busy, error, run } = useGuardedAction("Couldn't save that. Try again.");

  // A finished day takes no more, and the list is stored whole, so adding to
  // one that is not known could erase it. Today handles both.
  const isOver = !hasActiveDay && Boolean(day.data?.reviewedAt);
  if (day.status === "unconfirmed" || isOver) {
    return (
      <Link href="/today" className={BLUE_PRIMARY_BUTTON_CLASS}>
        Open Today
      </Link>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || day.status !== "confirmed") return;
    void run("save", () => {
      const batch = writeBatch(getFirebaseDb());
      stagePriorities(batch, uid, today, addPriority(day.data?.priorities ?? [], { title }));
      return batch.commit();
    });
  };

  return (
    <form onSubmit={submit}>
      <label htmlFor="first-priority" className="text-sm font-medium">
        First, what matters most today?
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="first-priority"
          type="text"
          value={title}
          maxLength={PRIORITY_TITLE_MAX_LENGTH}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Type one thing"
          autoComplete="off"
          enterKeyHint="done"
          className={cn(BLOCK_FIELD_CLASS, "h-11 min-w-0 flex-1")}
        />
        <button
          type="submit"
          disabled={busy.size > 0 || day.status !== "confirmed" || !title.trim()}
          className={BLUE_PRIMARY_BUTTON_CLASS}
        >
          Save
        </button>
      </div>
      <InlineError>{error}</InlineError>
    </form>
  );
}
