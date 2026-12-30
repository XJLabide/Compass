"use client";

import { useState } from "react";

import Card from "@/components/ui/Card";
import type { LocalDate } from "@/lib/db/types";
import type { FitnessSessionRow } from "@/lib/fitness/overview";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import ActivityList from "./ActivityList";

const FIRST_SHOWN = 10;

/** The latest activities, and the rest of them on request. */
export default function ActivityHistoryCard({
  title,
  rows,
  today,
}: {
  title: string;
  rows: FitnessSessionRow[];
  today: LocalDate;
}) {
  const [showsAll, setShowsAll] = useState(false);
  const hidden = showsAll ? 0 : rows.length - FIRST_SHOWN;
  return (
    <Card id="history" title={title}>
      <ActivityList rows={hidden > 0 ? rows.slice(0, FIRST_SHOWN) : rows} today={today} />
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setShowsAll(true)}
          className={`${CARD_BUTTON_CLASS} mt-3`}
        >
          Show {hidden} more
        </button>
      ) : null}
    </Card>
  );
}
