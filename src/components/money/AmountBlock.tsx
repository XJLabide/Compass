import type { ReactNode } from "react";

import Block from "@/components/ui/Block";

/** The green block with one amount in it: a tab's main answer. */
export default function AmountBlock({
  id,
  title,
  amount,
  isNegative = false,
  children,
}: {
  id: string;
  title: string;
  /** Already formatted, so hidden amounts stay hidden. */
  amount: string;
  isNegative?: boolean;
  children?: ReactNode;
}) {
  return (
    <Block labelledBy={`${id}-heading`} tone="green">
      <h2 id={`${id}-heading`} className="text-base font-semibold">
        {title}
      </h2>
      <p
        className={`mt-1 break-words text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl ${
          isNegative ? "text-rose-300" : "text-white"
        }`}
      >
        {amount}
      </p>
      {children}
    </Block>
  );
}

/** Supporting text on the green block. */
export function BlockNote({ children }: { children: ReactNode }) {
  return <p className="mt-2 break-words text-sm tabular-nums text-[#c8ded4]">{children}</p>;
}
