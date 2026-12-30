import type { RefObject } from "react";
import { Minus, Plus } from "lucide-react";

const BUTTON_CLASS =
  "flex h-14 w-11 shrink-0 items-center justify-center text-white transition-colors hover:bg-white/10 active:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white min-[390px]:w-[52px]";

/** A number to tap up and down with one thumb, or to type. */
export default function NumberStepper({
  id,
  label,
  hint,
  value,
  allowDecimals = false,
  inputRef,
  onChange,
  onStep,
}: {
  id: string;
  label: string;
  /** At the end of the label, such as a unit or what to aim for. */
  hint?: string;
  value: string;
  allowDecimals?: boolean;
  inputRef?: RefObject<HTMLInputElement>;
  onChange: (value: string) => void;
  onStep: (direction: 1 | -1) => void;
}) {
  const name = label.toLowerCase();
  return (
    <div className="min-w-0 flex-1">
      <label
        htmlFor={id}
        className="flex items-baseline justify-between gap-2 text-sm font-medium text-neutral-200"
      >
        <span>{label}</span>
        {hint ? (
          <span className="truncate font-normal tabular-nums text-neutral-400">{hint}</span>
        ) : null}
      </label>
      <div className="mt-1.5 flex items-center overflow-hidden rounded-2xl bg-[#2a2a2e]">
        <button
          type="button"
          aria-label={`Less ${name}`}
          onClick={() => onStep(-1)}
          className={BUTTON_CLASS}
        >
          <Minus aria-hidden="true" className="h-5 w-5" />
        </button>
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode={allowDecimals ? "decimal" : "numeric"}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="–"
          value={value}
          onChange={(event) =>
            onChange(event.target.value.replace(allowDecimals ? /[^0-9.,]/g : /[^0-9]/g, ""))
          }
          onFocus={(event) => event.currentTarget.select()}
          className="h-14 w-full min-w-0 flex-1 bg-transparent text-center text-lg font-semibold tabular-nums text-white outline-none placeholder:text-neutral-400 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white min-[360px]:text-2xl min-[390px]:text-[26px]"
        />
        <button
          type="button"
          aria-label={`More ${name}`}
          onClick={() => onStep(1)}
          className={BUTTON_CLASS}
        >
          <Plus aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
