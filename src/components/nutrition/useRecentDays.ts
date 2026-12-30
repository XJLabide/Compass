"use client";

import { useEffect, useState } from "react";
import { onSnapshot, query, where } from "firebase/firestore";

import { shiftLocalDate } from "@/components/checkin/DatePicker";
import { dailyCollectionPath } from "@/lib/db/paths";
import type { DailyDoc, LocalDate } from "@/lib/db/types";
import { RECENT_FOOD_DAYS } from "@/lib/nutrition/quickFoods";

/**
 * The two weeks before a day. Null while they load. Suggestions are extra, so
 * if they cannot load the page simply goes without.
 */
export function useRecentDays(uid: string | null | undefined, date: LocalDate): DailyDoc[] | null {
  const [state, setState] = useState<{ date: LocalDate; days: DailyDoc[] } | null>(null);
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(
        dailyCollectionPath(uid),
        where("localDate", ">=", shiftLocalDate(date, -RECENT_FOOD_DAYS)),
        where("localDate", "<", date),
      ),
      (snap) => setState({ date, days: snap.docs.map((doc) => doc.data()) }),
      (cause) => {
        console.error("Loading recent food failed", cause);
        setState({ date, days: [] });
      },
    );
  }, [uid, date]);
  return state?.date === date ? state.days : null;
}
