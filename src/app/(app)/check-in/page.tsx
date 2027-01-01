"use client";

import Link from "next/link";
import clsx from "clsx";
import { useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import CheckInForm from "@/components/checkin/CheckInForm";
import {
  backfillMinDate,
  isWithinBackfillWindow,
  shiftLocalDate,
} from "@/components/checkin/DatePicker";
import RecentCards, { hasRecent } from "@/components/checkin/RecentCards";
import PastDaysButton from "@/components/today/PastDaysButton";
import PageHeader from "@/components/ui/PageHeader";
import Skeleton from "@/components/ui/Skeleton";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useDailyRange } from "@/lib/db/useDailyRange";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { longDate } from "@/lib/today/dates";

/** How far back the cards beside the form look. */
const RECENT_DAYS = 13;

/**
 * `/check-in`: the optional daily log (weight, sleep, water, steps, mood, note).
 * `?date=YYYY-MM-DD` opens another day; days before the past week are read-only.
 */
export default function CheckInPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { uid, effectiveProfile } = useUserData();
  const { activeDate: today } = useActiveDay();

  const minDate = backfillMinDate(today);
  const dateParam = searchParams.get("date") ?? "";
  const requested = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today;
  const isEditable = isWithinBackfillWindow(requested, today, minDate);

  const recent = useDailyRange(uid, shiftLocalDate(requested, -RECENT_DAYS), requested);
  const showsRecent = recent !== null && hasRecent(recent);

  const pickDate = useCallback(
    (next: string) =>
      router.replace(next === today ? "/check-in" : `/check-in?date=${next}`),
    [router, today],
  );

  return (
    <section>
      <PageHeader title="Daily log">
        {effectiveProfile ? (
          <PastDaysButton
            date={isEditable ? requested : today}
            today={today}
            onPick={pickDate}
            onPickOlder={(date) => router.push(`/history/${date}`)}
          />
        ) : null}
      </PageHeader>

      {!effectiveProfile ? (
        <Skeleton className="mt-4 h-96 w-full rounded-2xl" />
      ) : isEditable ? (
        // The space below is for the save button, which stays in view.
        <div
          className={clsx(
            "mt-4 grid items-start gap-3 pb-32",
            showsRecent && "lg:grid-cols-[minmax(0,1.43fr)_minmax(0,1fr)]",
          )}
        >
          <CheckInForm
            profile={effectiveProfile}
            initialLocalDate={requested}
            hideHeader
            hideDatePicker
          />
          {showsRecent ? (
            <div className="min-w-0 space-y-3">
              <RecentCards
                days={recent}
                date={requested}
                today={today}
                unitSystem={effectiveProfile.unitSystem}
              />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 rounded-2xl bg-[#18181a] p-4 text-sm text-neutral-400 sm:p-6">
          <p>{longDate(requested)} can no longer be edited here.</p>
          <Link
            href={requested < minDate ? `/history/${requested}` : "/check-in"}
            className="mt-1 inline-flex min-h-11 items-center font-medium text-accent hover:underline"
          >
            {requested < minDate ? "View that day" : "Open today's log"}
          </Link>
        </div>
      )}
    </section>
  );
}
