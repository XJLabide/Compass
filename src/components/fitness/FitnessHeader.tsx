import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import clsx from "clsx";

import PageHeader from "@/components/ui/PageHeader";
import { TAB_SCROLLER_CLASS, tabClass } from "@/components/ui/PageTabs";
import { SOLID_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "overview", label: "Overview", href: "/fitness" },
  { id: "strength", label: "Strength", href: "/fitness/weight-lifting" },
  { id: "running", label: "Running", href: "/fitness/running" },
  { id: "sports", label: "Sports", href: "/fitness/sports" },
] as const;

/** The title row and tabs shared by the four Fitness pages. */
export default function FitnessHeader({ active }: { active: (typeof TABS)[number]["id"] }) {
  return (
    <div className="space-y-3">
      <PageHeader title="Fitness">
        <Link
          href="/workout/program"
          aria-label="Program settings"
          className={cn(SOLID_BUTTON_CLASS, "w-11 px-0 sm:w-auto sm:px-5")}
        >
          <SlidersHorizontal aria-hidden="true" className="h-5 w-5 sm:h-4 sm:w-4" />
          <span className="hidden sm:inline">Program settings</span>
        </Link>
      </PageHeader>
      <nav aria-label="Fitness sections" className={TAB_SCROLLER_CLASS}>
        <div className="flex w-max gap-1">
          {TABS.map(({ id, label, href }) => (
            <Link
              key={id}
              href={href}
              aria-current={id === active ? "page" : undefined}
              className={clsx(tabClass(id === active), "inline-flex items-center")}
            >
              {label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
