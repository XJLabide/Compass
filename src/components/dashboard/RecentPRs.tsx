import Link from "next/link";

import OpenLink from "@/components/dashboard/OpenLink";
import Card from "@/components/ui/Card";
import type { PRDoc, UnitSystem } from "@/lib/db/types";
import { monthDay } from "@/lib/today/dates";
import { kgToDisplay, roundDisplayWeight, weightUnitLabel } from "@/lib/workout/units";

/** The latest personal records. Each opens its exercise. */
export default function RecentPRs({
  prs,
  unitSystem,
}: {
  prs: PRDoc[];
  unitSystem: UnitSystem;
}) {
  const weight = (kg: number) =>
    `${roundDisplayWeight(kgToDisplay(kg, unitSystem))} ${weightUnitLabel(unitSystem)}`;
  return (
    <Card id="prs" title="Recent PRs" action={<OpenLink href="/fitness" name="fitness" />}>
      <ul className="divide-y divide-white/10">
        {prs.map((pr) => (
          <li key={`${pr.sessionId}-${pr.exerciseId}-${pr.localDate}`}>
            <Link
              href={`/exercise/${pr.exerciseId}`}
              className="-mx-2 flex min-h-14 items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="min-w-0 text-neutral-100">
                <span className="line-clamp-2 break-words">{pr.exerciseName}</span>
                <span className="block text-neutral-400">{monthDay(pr.localDate)}</span>
              </span>
              <span className="shrink-0 text-right tabular-nums text-neutral-100">
                {weight(pr.weightKg)} × {pr.reps}
                <span className="block text-neutral-400">1RM about {weight(pr.e1RMKg)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
