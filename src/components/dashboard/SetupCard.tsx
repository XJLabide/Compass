import Link from "next/link";
import { Check } from "lucide-react";

import Card from "@/components/ui/Card";
import type { SetupStep } from "@/lib/dashboard/setup";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** The setup steps that are done on other pages. */
export default function SetupCard({ steps }: { steps: SetupStep[] }) {
  return (
    <Card id="setup-steps" title="Steps">
      <ul className="divide-y divide-white/10">
        {steps.map(({ id, label, detail, action, href, isDone }) => (
          <li key={id} className="flex min-h-14 items-center gap-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              <span className={isDone ? "block text-neutral-400" : "block text-neutral-100"}>
                {label}
              </span>
              {isDone ? null : <span className="block text-neutral-400">{detail}</span>}
            </span>
            {isDone ? (
              <span className="flex min-h-11 items-center gap-2 text-neutral-400">
                <Check aria-hidden="true" className="h-4 w-4 text-accent" />
                Done
              </span>
            ) : (
              <Link href={href} aria-label={label} className={CARD_BUTTON_CLASS}>
                {action}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
