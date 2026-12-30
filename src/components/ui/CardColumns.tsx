import { Children, type ReactNode } from "react";
import clsx from "clsx";

/** Cards of different heights, packed into two columns on wide screens. */
export default function CardColumns({ children }: { children: ReactNode }) {
  const cards = Children.toArray(children);
  return (
    <div
      className={clsx(
        "[&>*:not(:last-child)]:mb-3 [&>*]:break-inside-avoid",
        cards.length > 1 && "md:columns-2 md:gap-3",
      )}
    >
      {cards}
    </div>
  );
}
