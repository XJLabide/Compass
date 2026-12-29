import type { ComponentPropsWithoutRef } from "react";
import clsx from "clsx";

/**
 * 16px on phones: anything smaller makes an iPhone zoom in when the field is
 * tapped, and stay zoomed.
 */
export const FIELD_TEXT_CLASS = "text-base md:text-sm";

/** A field on a card or in a dialog. Add a height or padding. */
export const FIELD_CLASS = `block w-full rounded-lg border border-white/15 bg-[#202023] px-3 ${FIELD_TEXT_CLASS} text-neutral-100 placeholder:text-neutral-400 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40`;

/** The same field on the blue block. */
export const BLOCK_FIELD_CLASS = `block w-full rounded-lg border border-white/15 bg-[#0e2b3c] px-3 ${FIELD_TEXT_CLASS} text-white placeholder:text-[#c1d2da] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60`;

export const FIELD_LABEL_CLASS =
  "flex items-baseline justify-between text-sm font-medium text-neutral-200";

/** A labelled one-line field, with its unit at the end of the label. */
export function TextField({
  id,
  label,
  unit,
  className,
  ...input
}: { id: string; label: string; unit?: string } & ComponentPropsWithoutRef<"input">) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={FIELD_LABEL_CLASS}>
        <span>{label}</span>
        {unit ? <span className="text-xs text-neutral-400">{unit}</span> : null}
      </label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        className={clsx(FIELD_CLASS, "mt-2 h-11", className)}
        {...input}
      />
    </div>
  );
}

/** A labelled list of choices. Pass the `option` elements as children. */
export function SelectField({
  id,
  label,
  className,
  ...select
}: { id: string; label: string } & ComponentPropsWithoutRef<"select">) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={FIELD_LABEL_CLASS}>
        {label}
      </label>
      <select
        id={id}
        className={clsx(
          FIELD_CLASS,
          "mt-2 h-11 disabled:cursor-not-allowed disabled:opacity-60",
          className,
        )}
        {...select}
      />
    </div>
  );
}

export function TextAreaField({
  id,
  label,
  className,
  ...textarea
}: { id: string; label: string } & ComponentPropsWithoutRef<"textarea">) {
  return (
    <div>
      <label htmlFor={id} className={FIELD_LABEL_CLASS}>
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        className={clsx(FIELD_CLASS, "mt-2 py-2", className)}
        {...textarea}
      />
    </div>
  );
}
