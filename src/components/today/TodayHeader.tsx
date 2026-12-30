"use client";

import type { RefObject } from "react";

import PageHeader from "@/components/ui/PageHeader";
import type { LocalDate } from "@/lib/db/types";
import { dayName, longDate, shortDate } from "@/lib/today/dates";
import { SOLID_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import PastDaysButton from "./PastDaysButton";

export default function TodayHeader({
  titleRef,
  date,
  today,
  actualDate,
  isCarriedOver,
  isLoading,
  onPickDate,
  onEndDay,
}: {
  /** Receives focus after the day ends. */
  titleRef: RefObject<HTMLHeadingElement>;
  /** The day on screen. */
  date: LocalDate;
  /** The day the user is working in. */
  today: LocalDate;
  actualDate: LocalDate;
  isCarriedOver: boolean;
  /** The date depends on the profile, so it stays hidden until that is known. */
  isLoading: boolean;
  onPickDate: (date: LocalDate) => void;
  /** Omitted when there is no day to end, or the block already offers it. */
  onEndDay?: () => void;
}) {
  const isPastDay = date !== today;
  const openDay = dayName(today, actualDate);
  return (
    <PageHeader
      title={longDate(date)}
      shortTitle={shortDate(date)}
      titleRef={titleRef}
      className={isLoading ? "invisible" : undefined}
      note={
        !isPastDay && isCarriedOver ? (
          <p className="mt-2 text-sm text-amber-200">
            You&apos;re still on {openDay}. End that day to start today.
          </p>
        ) : null
      }
    >
      <PastDaysButton date={date} today={today} onPick={onPickDate} />
      {isPastDay ? (
        <button
          type="button"
          onClick={() => onPickDate(today)}
          className={`${SOLID_BUTTON_CLASS} whitespace-nowrap`}
        >
          Back to {isCarriedOver ? openDay : "today"}
        </button>
      ) : null}
      {onEndDay ? (
        <button
          type="button"
          onClick={onEndDay}
          className={`${SOLID_BUTTON_CLASS} whitespace-nowrap`}
        >
          End day
        </button>
      ) : null}
    </PageHeader>
  );
}
