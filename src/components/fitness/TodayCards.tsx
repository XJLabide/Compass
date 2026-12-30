import Link from "next/link";

import Card, { CARD_LINK_CLASS, InlineError } from "@/components/ui/Card";
import type { FitnessHealthMetricsDoc } from "@/lib/db/types";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import HealthNumbers from "./HealthNumbers";

/** Today's Apple Health numbers, and logging anything that is not a workout. */
export function TodayCard({
  metrics,
  failed,
  onLogRun,
  onLogSport,
}: {
  metrics: FitnessHealthMetricsDoc | null;
  failed: boolean;
  onLogRun: () => void;
  onLogSport: () => void;
}) {
  return (
    <Card id="today" title="Today">
      <div className="mt-1">
        {failed ? (
          <InlineError>Couldn&apos;t load your Apple Health numbers.</InlineError>
        ) : metrics ? (
          <HealthNumbers metrics={metrics} />
        ) : (
          <p className="text-sm text-neutral-400">
            Nothing from Apple Health yet today. It appears after your next sync.
          </p>
        )}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" onClick={onLogRun} className={CARD_BUTTON_CLASS}>
          Log run
        </button>
        <button type="button" onClick={onLogSport} className={CARD_BUTTON_CLASS}>
          Log sport
        </button>
      </div>
    </Card>
  );
}

/** Takes the place of Today's numbers when there is no watch behind them. */
export function LogNowCard({
  onLogRun,
  onLogSport,
}: {
  onLogRun: () => void;
  onLogSport: () => void;
}) {
  const kinds = [
    { label: "Run", detail: "Distance and time", action: "Log run", onLog: onLogRun },
    {
      label: "Sport",
      detail: "Badminton, basketball and more",
      action: "Log sport",
      onLog: onLogSport,
    },
  ];
  return (
    <Card id="log-now" title="Log something now">
      <ul className="divide-y divide-white/10">
        {kinds.map(({ label, detail, action, onLog }) => (
          <li key={label} className="flex min-h-14 items-center justify-between gap-3 py-2 text-sm">
            <span className="text-neutral-100">
              {label}
              <span className="block text-neutral-400">{detail}</span>
            </span>
            <button
              type="button"
              onClick={onLog}
              aria-label={action}
              className={CARD_BUTTON_CLASS}
            >
              Log
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function WatchCard() {
  return (
    <Card
      id="watch"
      title="Bring in your watch"
      action={
        <Link href="/settings#integrations" className={CARD_LINK_CLASS}>
          Connect in Settings
        </Link>
      }
    >
      <p className="max-w-[65ch] text-sm text-neutral-400">
        Steps, active calories, sleep and heart rate come from Apple Health through the Conduit app.
        In Conduit, turn on Steps, Active Energy Burned, Basal Energy Burned, Heart Rate, Resting
        Heart Rate and Sleep Analysis, then run a sync.
      </p>
    </Card>
  );
}
