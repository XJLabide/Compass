import { Plus } from "lucide-react";

import Block from "@/components/ui/Block";
import { BLUE_PRIMARY_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** This week's running distance or sports time, and the button to log more. */
export default function WeekGoalBlock({
  title,
  value,
  unit,
  goal,
  note,
  action,
  onLog,
}: {
  title: string;
  value: number;
  unit: string;
  goal?: number;
  /** Shown when no weekly target is set. */
  note: string;
  action: string;
  onLog: () => void;
}) {
  const left = goal ? Math.max(0, Math.round((goal - value) * 10) / 10) : 0;
  const goalText = goal
    ? left > 0
      ? `${left.toLocaleString()} ${unit} left to reach ${goal.toLocaleString()} ${unit}`
      : `Weekly target of ${goal.toLocaleString()} ${unit} reached`
    : note;
  return (
    <Block labelledBy="week-goal-heading">
      <h2 id="week-goal-heading" className="text-base font-semibold">
        {title}
      </h2>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <strong className="text-[clamp(3.5rem,6vw,4.5rem)] font-semibold leading-none tracking-[-0.045em] tabular-nums">
          {value.toLocaleString()}
        </strong>
        <span className="text-lg font-medium">{unit}</span>
      </p>
      <p className="mt-3 text-sm text-[#c1d2da]">{goalText}</p>
      {goal ? (
        <div
          role="progressbar"
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={goal}
          aria-valuenow={Math.min(value, goal)}
          aria-valuetext={goalText}
          className="mt-5 h-2 overflow-hidden rounded-full bg-[#34606f]"
        >
          <div
            className="h-full rounded-full bg-[#19c6ed]"
            style={{ width: `${Math.min(100, (value / goal) * 100)}%` }}
          />
        </div>
      ) : null}
      <button type="button" onClick={onLog} className={`${BLUE_PRIMARY_BUTTON_CLASS} mt-5`}>
        <Plus aria-hidden="true" className="h-4 w-4" />
        {action}
      </button>
    </Block>
  );
}

/** The same place before anything is logged, so it does not start with a 0. */
export function FirstLogBlock({
  title,
  detail,
  action,
  onLog,
}: {
  title: string;
  detail: string;
  action: string;
  onLog: () => void;
}) {
  return (
    <Block labelledBy="week-goal-heading">
      <h2
        id="week-goal-heading"
        className="text-[26px] font-semibold leading-tight tracking-tight"
      >
        {title}
      </h2>
      <p className="mt-2 text-sm text-[#c1d2da]">{detail}</p>
      <button type="button" onClick={onLog} className={`${BLUE_PRIMARY_BUTTON_CLASS} mt-5`}>
        <Plus aria-hidden="true" className="h-4 w-4" />
        {action}
      </button>
    </Block>
  );
}
