import Link from "next/link";

import Card, { CARD_LINK_CLASS } from "@/components/ui/Card";
import MeterRow from "@/components/ui/MeterRow";
import { wholeNumber } from "@/lib/nutrition/meals";

export interface Macro {
  label: string;
  logged: number;
  target: number;
  /** Energy in one gram. */
  kcalPerGram: number;
  barClass: string;
}

/** The day's protein, carbs and fat, or only the targets until food is logged. */
export default function MacrosCard({
  macros,
  calorieTarget,
  hasFood,
}: {
  macros: Macro[];
  calorieTarget: number;
  hasFood: boolean;
}) {
  const editLink = (
    <Link href="/settings#targets" aria-label="Edit targets" className={CARD_LINK_CLASS}>
      Edit
    </Link>
  );

  if (!hasFood) {
    const targets = [
      ...macros.map(({ label, target }) => ({ label, value: `${target} g` })),
      { label: "Calories", value: `${wholeNumber(calorieTarget)} kcal` },
    ];
    return (
      <Card id="macros" title="Daily targets" action={editLink}>
        <dl className="divide-y divide-white/10 text-sm">
          {targets.map(({ label, value }) => (
            <div key={label} className="flex justify-between gap-3 py-3 first:pt-2 last:pb-0">
              <dt className="text-neutral-100">{label}</dt>
              <dd className="tabular-nums text-neutral-100">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
    );
  }

  return (
    <Card id="macros" title="Macros" action={editLink}>
      <div className="mt-2 space-y-4">
        {macros.map(({ label, logged, target, barClass }) => (
          <MeterRow
            key={label}
            label={label}
            value={`${wholeNumber(logged)} of ${target} g`}
            share={logged / target}
            barClass={barClass}
          />
        ))}
      </div>
      <EnergySplit macros={macros} />
    </Card>
  );
}

function EnergySplit({ macros }: { macros: Macro[] }) {
  const energy = macros.map(({ logged, kcalPerGram }) => logged * kcalPerGram);
  const total = energy.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return null;
  const shares = energy.map((value) => Math.round((value / total) * 100));
  // The last one takes the rounding, so they add up to 100.
  shares[2] = 100 - shares[0] - shares[1];

  return (
    <div className="mt-5 border-t border-white/10 pt-4">
      <p className="text-sm text-neutral-100">Where the energy came from</p>
      <p className="mt-1 text-sm tabular-nums text-neutral-400">
        {macros.map(({ label }, index) => `${label} ${shares[index]}%`).join(" · ")}
      </p>
      <div aria-hidden="true" className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full">
        {macros.map(({ label, barClass }, index) =>
          shares[index] > 0 ? (
            <span key={label} className={barClass} style={{ width: `${shares[index]}%` }} />
          ) : null,
        )}
      </div>
    </div>
  );
}
