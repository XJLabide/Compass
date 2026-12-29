import Link from "next/link";
import { ChevronRight } from "lucide-react";

import Card from "@/components/ui/Card";

export interface SetupStep {
  label: string;
  detail: string;
  href: string;
}

/** Shown before anything is logged, in the place of the week's numbers. */
export default function SetupCard({ steps }: { steps: SetupStep[] }) {
  return (
    <Card id="setup" title="Set up Compass">
      <ul className="divide-y divide-white/10">
        {steps.map(({ label, detail, href }) => (
          <li key={label}>
            <Link
              href={href}
              className="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="min-w-0 flex-1 text-neutral-100">
                {label}
                <span className="block text-neutral-400">{detail}</span>
              </span>
              <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
