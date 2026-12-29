"use client";

import clsx from "clsx";

/** For a row of links that looks the same, when each tab is its own page. */
export const TAB_SCROLLER_CLASS =
  "-mx-3 overflow-x-auto px-3 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden";
export const tabClass = (isActive: boolean) =>
  clsx(
    "h-11 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white",
    isActive ? "bg-[#2a2a2e] text-white" : "text-neutral-400 hover:text-white",
  );

/**
 * Switches what a page shows. On phones the row scrolls sideways, out to the
 * edges of the screen, so every tab keeps its full size.
 */
export default function PageTabs<Id extends string>({
  label,
  tabs,
  active,
  onChange,
}: {
  /** Accessible name of the set. */
  label: string;
  tabs: readonly { id: Id; label: string }[];
  active: Id;
  onChange: (id: Id) => void;
}) {
  return (
    <div className={TAB_SCROLLER_CLASS}>
      <div role="tablist" aria-label={label} className="flex w-max gap-1">
        {tabs.map((tab) => {
          const isActive = tab.id === active;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.id)}
              className={tabClass(isActive)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
