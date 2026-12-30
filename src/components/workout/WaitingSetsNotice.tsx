import { CloudOff } from "lucide-react";

import { InlineError } from "@/components/ui/Card";
import { countLabel } from "@/lib/fitness/format";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** Says where new sets are while they are not on the server yet. */
export default function WaitingSetsNotice({
  count,
  online,
  finishedElsewhere,
  busy,
  error,
  onRetry,
  onRecover,
}: {
  /** Sets that are only on this device. */
  count: number;
  online: boolean;
  finishedElsewhere: boolean;
  busy: boolean;
  error: string;
  onRetry: () => void;
  /** Keeps the sets as a workout of their own. */
  onRecover: () => void;
}) {
  const sets = countLabel(count, "set");
  const are = count === 1 ? "is" : "are";
  let title: string;
  let text: string;
  if (finishedElsewhere) {
    title = "This workout was finished somewhere else.";
    text = `Your ${count === 1 ? "newest set" : `${count} newest sets`} did not make it in. ${count === 1 ? "It is" : "They are"} still safe on this device.`;
  } else if (!online) {
    title = "You are offline. Keep logging.";
    text =
      count > 0
        ? `${sets} ${are} saved on this device and will sync by ${count === 1 ? "itself" : "themselves"}. Finish once you are back online.`
        : "New sets are saved on this device. Finish once you are back online.";
  } else {
    title = "Your connection is slow. Keep logging.";
    text = `${sets} ${are} saved on this device and still syncing.`;
  }
  return (
    <section role="status" className="flex gap-3 rounded-2xl bg-[#18181a] p-4">
      <CloudOff aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-amber-200" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-amber-200">{title}</p>
        <p className="mt-0.5 text-sm text-neutral-300">{text}</p>
        <InlineError>{error}</InlineError>
        {finishedElsewhere ? (
          <button
            type="button"
            disabled={busy}
            onClick={onRecover}
            className={`${SUBMIT_BUTTON_CLASS} mt-3`}
          >
            {busy ? "Saving..." : "Save them as a new workout"}
          </button>
        ) : online ? (
          <button
            type="button"
            disabled={busy}
            onClick={onRetry}
            className={`${CARD_BUTTON_CLASS} mt-3`}
          >
            {busy ? "Syncing..." : "Try again"}
          </button>
        ) : null}
      </div>
    </section>
  );
}
