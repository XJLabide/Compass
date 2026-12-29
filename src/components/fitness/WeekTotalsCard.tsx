"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useState } from "react";

import Card, { CARD_LINK_CLASS } from "@/components/ui/Card";
import MeterRow from "@/components/ui/MeterRow";
import type { Profile } from "@/lib/db/types";
import { countLabel, formatKm } from "@/lib/fitness/format";
import type { FitnessWeekTotals } from "@/lib/fitness/overview";
import WeeklyTargetsDialog from "./WeeklyTargetsDialog";

/** The chosen week in numbers, against the weekly targets that are set. */
export default function WeekTotalsCard({
  uid,
  totals,
  goals = {},
}: {
  uid: string;
  totals: FitnessWeekTotals;
  goals?: Profile["fitnessGoals"];
}) {
  const [editing, setEditing] = useState(false);
  const hasGoals = Object.values(goals ?? {}).some(Boolean);
  const { strengthSessions, runningKm, sportsMinutes } = goals ?? {};

  // Without a target, a 0 is left out so it does not read as a result.
  const count = (value: number, unit: string) => (value > 0 ? countLabel(value, unit) : null);
  const kinds: { label: string; href?: string; value: string | null; share?: number }[] = [
    {
      label: "Strength",
      href: "/fitness/weight-lifting",
      value: strengthSessions
        ? `${totals.strength} of ${countLabel(strengthSessions, "session")}`
        : count(totals.strength, "session"),
      share: strengthSessions && totals.strength / strengthSessions,
    },
    {
      label: "Running",
      href: "/fitness/running",
      value: runningKm
        ? `${totals.runningKm} of ${formatKm(runningKm)}`
        : count(totals.running, "run"),
      share: runningKm && totals.runningKm / runningKm,
    },
    ...(totals.walking > 0
      ? [{ label: "Walking", value: countLabel(totals.walking, "walk") }]
      : []),
    {
      label: "Sports",
      href: "/fitness/sports",
      value: sportsMinutes
        ? `${totals.sportsMinutes} of ${sportsMinutes} min`
        : count(totals.sports, "session"),
      share: sportsMinutes && totals.sportsMinutes / sportsMinutes,
    },
  ];
  const stats = [
    { label: "Sessions", value: totals.sessions.toLocaleString() },
    { label: "Active time", value: `${totals.activeMinutes.toLocaleString()} min` },
    { label: "Run distance", value: formatKm(totals.runningKm) },
  ];

  return (
    <Card
      id="totals"
      title="Weekly totals"
      action={
        <button type="button" onClick={() => setEditing(true)} className={CARD_LINK_CLASS}>
          {hasGoals ? "Edit targets" : "Set targets"}
        </button>
      }
    >
      {totals.sessions > 0 ? (
        <dl className="mt-1 grid grid-cols-3 gap-3">
          {stats.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-neutral-400">{label}</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums text-white">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-neutral-400">Nothing logged in this week.</p>
      )}
      <ul className="mt-3 divide-y divide-white/10 border-t border-white/10">
        {kinds.map(({ label, href, value, share }) => {
          const content = share === undefined ? (
            <span className="flex flex-1 justify-between gap-3 text-sm">
              <span className="text-neutral-100">{label}</span>
              <span className="tabular-nums text-neutral-400">{value}</span>
            </span>
          ) : (
            <span className="block flex-1 py-2.5">
              <MeterRow label={label} value={value ?? ""} share={share} />
            </span>
          );
          return (
            <li key={label}>
              {href ? (
                <Link
                  href={href}
                  className="-mx-2 flex min-h-11 items-center gap-2 rounded-lg px-2 transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {content}
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
                </Link>
              ) : (
                <div className="flex min-h-11 items-center pr-6">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
      <WeeklyTargetsDialog open={editing} onOpenChange={setEditing} uid={uid} goals={goals} />
    </Card>
  );
}
