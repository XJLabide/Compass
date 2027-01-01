"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { BookOpen, History } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  backfillMinDate,
  isWithinBackfillWindow,
  shiftLocalDate,
} from "@/components/checkin/DatePicker";
import StartDayPrompt from "@/components/day/StartDayPrompt";
import NutritionDay from "@/components/nutrition/NutritionDay";
import PastDaysButton from "@/components/today/PastDaysButton";
import { CARD_LINK_CLASS, CardSkeleton, InlineError } from "@/components/ui/Card";
import PageHeader from "@/components/ui/PageHeader";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { dailyPath, profilePath } from "@/lib/db/paths";
import type { FavoriteFood, LocalDate, LoggedMealItem } from "@/lib/db/types";
import { useDailyRange } from "@/lib/db/useDailyRange";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { sumFood } from "@/lib/nutrition/meals";
import { RECENT_FOOD_DAYS } from "@/lib/nutrition/quickFoods";
import { longDate, shortDate } from "@/lib/today/dates";
import { SOLID_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { cn } from "@/lib/utils";

const HEADER_BUTTON_CLASS = cn(SOLID_BUTTON_CLASS, "w-11 px-0 sm:w-auto sm:px-5");

/**
 * `/nutrition`: what is left to eat, and the food logged so far.
 * `?date=YYYY-MM-DD` opens another day; days before the past week are read-only.
 */
export default function NutritionPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { uid, effectiveProfile, profileLoaded } = useUserData();
  const { activeDate: today, hasActiveDay } = useActiveDay();
  const [libraryOpen, setLibraryOpen] = useState(false);

  const dateParam = searchParams.get("date") ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today;
  const isToday = date === today;
  const canEdit = isWithinBackfillWindow(date, today, backfillMinDate(today));
  const day = useFoodDay(uid, date);
  const dayBefore = shiftLocalDate(date, -1);
  const recentDays = useDailyRange(uid, shiftLocalDate(date, -RECENT_FOOD_DAYS), dayBefore);

  const pickDate = useCallback(
    (next: string) => router.replace(next === today ? "/nutrition" : `/nutrition?date=${next}`),
    [router, today],
  );

  const saveFoods = async (favoriteFoods: FavoriteFood[]) => {
    if (!uid) return;
    await waitForWriteAcknowledgement(
      setDoc(
        profilePath(uid),
        { favoriteFoods, updatedAt: serverTimestamp() },
        { merge: true },
      ),
    );
  };

  // Earlier days stay open for viewing and logging after the day has ended.
  const needsDay = isToday && !hasActiveDay;

  return (
    <section className="space-y-6">
      <PageHeader
        title="Nutrition"
        note={
          isToday ? null : (
            <div className="flex flex-wrap items-center gap-x-4">
              <p className="text-sm text-neutral-300">
                {longDate(date)}
                {canEdit ? "" : ". You can change the last 7 days only."}
              </p>
              <Link href="/nutrition" className={CARD_LINK_CLASS}>
                Back to today
              </Link>
            </div>
          )
        }
      >
        {profileLoaded && effectiveProfile ? (
          <>
            {canEdit && !needsDay ? (
              <button
                type="button"
                onClick={() => setLibraryOpen(true)}
                aria-label="Food library"
                className={HEADER_BUTTON_CLASS}
              >
                <BookOpen aria-hidden="true" className="h-5 w-5 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">Food library</span>
              </button>
            ) : needsDay ? (
              <Link
                href="/nutrition/history"
                aria-label="History"
                className={HEADER_BUTTON_CLASS}
              >
                <History aria-hidden="true" className="h-5 w-5 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">History</span>
              </Link>
            ) : null}
            <PastDaysButton date={canEdit ? date : today} today={today} onPick={pickDate} />
          </>
        ) : null}
      </PageHeader>

      {!profileLoaded || !effectiveProfile ? (
        <DaySkeleton />
      ) : needsDay ? (
        <StartDayPrompt action="log meals" />
      ) : day.failed ? (
        // Logging onto a day that did not load would replace its food.
        <InlineError>Couldn&apos;t load this day&apos;s food. Reload the page to try again.</InlineError>
      ) : !day.items || !recentDays ? (
        <DaySkeleton />
      ) : (
        <div>
          {day.saveFailed ? (
            <div className="mb-3">
              <InlineError>Couldn&apos;t save that change to your food. Try again.</InlineError>
            </div>
          ) : null}
          <NutritionDay
            key={date}
            title={isToday ? "Left to eat today" : `Left on ${shortDate(date)}`}
            items={day.items}
            profile={effectiveProfile}
            date={date}
            isToday={isToday}
            recentDays={recentDays}
            dayBefore={dayBefore}
            readOnly={!canEdit}
            libraryOpen={libraryOpen}
            onLibraryOpenChange={setLibraryOpen}
            onItemsChange={day.save}
            onFoodsChange={saveFoods}
          />
        </div>
      )}
    </section>
  );
}

function DaySkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading your food</span>
      <div className="grid gap-3 lg:grid-cols-2">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </div>
  );
}

/** The food logged on one day. `items` is null while that day loads. */
function useFoodDay(uid: string | null | undefined, date: LocalDate) {
  const [loaded, setLoaded] = useState<{
    date: LocalDate;
    items: LoggedMealItem[];
    failed: boolean;
  } | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    setSaveFailed(false);
    if (!uid) return;
    return onSnapshot(
      dailyPath(uid, date),
      (snap) => setLoaded({ date, items: snap.data()?.loggedMeals ?? [], failed: false }),
      () => setLoaded({ date, items: [], failed: true }),
    );
  }, [uid, date]);

  const save = (items: LoggedMealItem[]) => {
    if (!uid) return;
    setSaveFailed(false);
    setDoc(
      dailyPath(uid, date),
      {
        localDate: date,
        loggedMeals: items,
        ...sumFood(items),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ).catch(() => setSaveFailed(true));
  };

  const current = loaded?.date === date ? loaded : null;
  return {
    items: current?.items ?? null,
    failed: current?.failed ?? false,
    saveFailed,
    save,
  };
}
