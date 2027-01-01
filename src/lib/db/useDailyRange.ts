"use client";

import { useEffect, useState } from "react";
import { onSnapshot, query, where } from "firebase/firestore";

import { dailyCollectionPath } from "@/lib/db/paths";
import type { DailyDoc, LocalDate } from "@/lib/db/types";

/**
 * The daily logs from `start` to `end`, both included, oldest first. Null while
 * they load. For extras beside the main content: if they cannot load, the page
 * goes without them.
 */
export function useDailyRange(
  uid: string | null | undefined,
  start: LocalDate,
  end: LocalDate,
): DailyDoc[] | null {
  const range = `${start}/${end}`;
  const [state, setState] = useState<{ range: string; days: DailyDoc[] } | null>(null);
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(
        dailyCollectionPath(uid),
        where("localDate", ">=", start),
        where("localDate", "<=", end),
      ),
      (snap) =>
        setState({
          range,
          days: snap.docs
            .map((doc) => doc.data())
            .sort((a, b) => a.localDate.localeCompare(b.localDate)),
        }),
      (cause) => {
        console.error("Loading recent days failed", cause);
        setState({ range, days: [] });
      },
    );
  }, [uid, start, end, range]);
  return state?.range === range ? state.days : null;
}
