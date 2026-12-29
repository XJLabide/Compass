import type { ReactNode } from "react";

import { FIELD_CLASS } from "@/components/ui/Field";

/** A field beside its label in a `SettingRow`. */
export const SETTING_FIELD_CLASS = `${FIELD_CLASS} h-11 sm:w-64 disabled:cursor-not-allowed disabled:opacity-60`;

/** Rows of settings, separated by lines. */
export function SettingRows({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-white/10">{children}</div>;
}

/**
 * One setting: what it is, what it changes, and its control. The control sits
 * below on phones and on the right of wider screens.
 */
export default function SettingRow({
  title,
  detail,
  htmlFor,
  children,
}: {
  title: string;
  detail?: ReactNode;
  /** Id of the field, when the control is one. Otherwise the row is a group. */
  htmlFor?: string;
  children: ReactNode;
}) {
  const text = (
    <>
      <span className="block text-sm font-medium text-neutral-100">{title}</span>
      {detail ? <span className="block text-sm text-neutral-400">{detail}</span> : null}
    </>
  );
  const className =
    "flex flex-col gap-3 py-4 last:pb-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6";
  if (htmlFor) {
    return (
      <div className={className}>
        <label htmlFor={htmlFor} className="min-w-0">
          {text}
        </label>
        <div className="shrink-0">{children}</div>
      </div>
    );
  }
  return (
    <div role="group" aria-label={title} className={className}>
      <div className="min-w-0">{text}</div>
      <div className="flex shrink-0 flex-wrap gap-2">{children}</div>
    </div>
  );
}
