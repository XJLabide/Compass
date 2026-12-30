import type { ReactNode, RefObject } from "react";

/**
 * The first thing on every page: its title, with at most two controls beside
 * it. They share the title's line on phones, so a control with an icon shows
 * only the icon there, as `PastDaysButton` does.
 */
export default function PageHeader({
  title,
  shortTitle,
  titleRef,
  note,
  className,
  children,
}: {
  title: string;
  /** Used on phones when the full title would push the controls down. */
  shortTitle?: string;
  /** Lets a page move focus here. */
  titleRef?: RefObject<HTMLHeadingElement>;
  /** One line under the title, such as a warning about the day. */
  note?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <header className={className}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <h1
          ref={titleRef}
          tabIndex={titleRef ? -1 : undefined}
          className="min-w-0 break-words text-[28px] font-semibold leading-tight tracking-tight text-white outline-none"
        >
          {shortTitle ? (
            <>
              <span className="sm:hidden">{shortTitle}</span>
              <span className="hidden sm:inline">{title}</span>
            </>
          ) : (
            title
          )}
        </h1>
        {children ? <div className="flex items-center gap-2">{children}</div> : null}
      </div>
      {note}
    </header>
  );
}
