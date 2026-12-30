import type { ReactNode } from "react";

export const CARD_LINK_CLASS =
  "inline-flex min-h-11 items-center rounded-lg text-sm font-medium text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";

/** A quiet card with a heading and an optional action on the right. */
export default function Card({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="min-w-0 rounded-2xl bg-[#18181a] p-4 sm:p-6"
    >
      <div className="-mt-2 flex min-h-11 items-center justify-between gap-3">
        <h2 id={`${id}-heading`} className="min-w-0 break-words text-base font-semibold text-white">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function CardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="h-60 animate-pulse rounded-2xl bg-[#18181a] motion-reduce:animate-none"
    />
  );
}

export function InlineError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-3 text-sm text-rose-200">
      {children}
    </p>
  );
}
