import type { ReactNode } from "react";

import {
  FINANCE_HERO_BACKGROUND_STYLE,
  FINANCE_HERO_CARD_CLASS,
} from "@/components/money/financeHeroStyles";
import { BLUE_HERO_BACKGROUND_STYLE, BLUE_HERO_CARD_CLASS } from "@/lib/ui/heroStyles";

const TONES = {
  blue: { style: BLUE_HERO_BACKGROUND_STYLE, className: BLUE_HERO_CARD_CLASS },
  /** Money only. */
  green: { style: FINANCE_HERO_BACKGROUND_STYLE, className: FINANCE_HERO_CARD_CLASS },
};

/** A sentence that fills the block, such as "What matters most today?" */
export const BLOCK_STATEMENT_CLASS =
  "text-[26px] font-semibold leading-tight tracking-tight";

/** The one coloured block on a page. It holds the main answer and action. */
export default function Block({
  labelledBy,
  tone = "blue",
  children,
}: {
  /** Id of the heading inside. */
  labelledBy: string;
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  const { style, className } = TONES[tone];
  return (
    <section aria-labelledby={labelledBy} style={style} className={className}>
      {children}
    </section>
  );
}
