import Link from "next/link";
import { ChevronRight } from "lucide-react";

import type { LocalDate, SessionDoc } from "@/lib/db/types";
import { formatKm, formatPace } from "@/lib/fitness/format";
import { activityName, activityType, type FitnessSessionRow } from "@/lib/fitness/overview";
import { dayName, daysBetween } from "@/lib/today/dates";

const KIND_LABELS = {
  running: "Run",
  walking: "Walk",
  sports: "Sport",
  weight_lifting: "Strength",
} as const;

const RESULT_LABELS = { win: "Won", loss: "Lost", draw: "Draw", none: "Match" } as const;

function whenLabel(date: LocalDate, today: LocalDate): string {
  const daysAgo = daysBetween(date, today);
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  return dayName(date, today);
}

function watchLabel(session: SessionDoc): string | null {
  if (session.source === "apple_health") {
    return session.healthKitLinkStatus === "needs_review"
      ? "Apple Watch, link needed"
      : "Apple Watch";
  }
  return session.linkedHealthKitWorkoutUUID ? "Apple Watch linked" : null;
}

/** "Won 21-18, against Downtown Squad" */
function matchLabel(session: SessionDoc): string | null {
  if (session.gameType !== "match") return null;
  const result = RESULT_LABELS[session.matchOutcome ?? "none"];
  return [
    session.score ? `${result} ${session.score}` : result,
    session.opponent ? `against ${session.opponent}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Finished activities, each a link to its details. */
export default function ActivityList({
  rows,
  today,
  showKind = false,
}: {
  rows: FitnessSessionRow[];
  today: LocalDate;
  /** Say whether it was a run, a walk, a sport or strength. */
  showKind?: boolean;
}) {
  return (
    <ul className="divide-y divide-white/10">
      {rows.map(({ id, session }) => {
        const kind = activityType(session);
        const isStrength = kind === "weight_lifting" && session.source !== "apple_health";
        const details = [
          showKind ? KIND_LABELS[kind] : null,
          whenLabel(session.localDate, today),
          watchLabel(session),
          session.healthKitStatus === "deleted" ? "Removed in Health" : null,
        ].filter(Boolean);
        const [mainNumber, ...numbers] = [
          session.distanceKm ? formatKm(session.distanceKm) : null,
          session.durationMin ? `${session.durationMin.toLocaleString()} min` : null,
          kind === "running" ? formatPace(session.paceMinPerKm) : null,
          session.caloriesBurned
            ? `${Math.round(session.caloriesBurned).toLocaleString()} kcal`
            : null,
          kind === "sports" && session.averageHeartRateBpm
            ? `${session.averageHeartRateBpm} bpm average`
            : null,
          kind === "sports" && session.maxHeartRateBpm ? `${session.maxHeartRateBpm} bpm peak` : null,
        ].filter(Boolean);
        const lines = [details.join(" · "), matchLabel(session), numbers.join(" · ")].filter(Boolean);

        return (
          <li key={id}>
            <Link
              href={isStrength ? `/workout/${id}` : `/fitness/activity/${id}`}
              className="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 py-2.5 text-sm transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 break-words text-neutral-100">
                  {activityName(session)}
                </span>
                {lines.map((line) => (
                  <span key={line} className="block break-words tabular-nums text-neutral-400">
                    {line}
                  </span>
                ))}
              </span>
              {mainNumber ? (
                <span className="shrink-0 tabular-nums text-neutral-100">{mainNumber}</span>
              ) : null}
              <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
