import { RotateCcw } from "lucide-react";

import { InlineError } from "@/components/ui/Card";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** What just happened to an entry, with Undo while that is possible. */
export default function EntryMessages({
  error,
  notice,
  onUndo,
}: {
  error: string | null;
  notice: string | null;
  onUndo?: () => void;
}) {
  if (!error && !notice) return null;
  return (
    <div className="mb-3">
      <InlineError>{error}</InlineError>
      {notice ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-1 flex flex-wrap items-center justify-between gap-3 text-sm text-emerald-200"
        >
          <span className="min-w-0 flex-1 basis-48 break-words">{notice}</span>
          {onUndo ? (
            <button type="button" onClick={onUndo} className={CARD_BUTTON_CLASS}>
              <RotateCcw aria-hidden="true" className="h-4 w-4" />
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
