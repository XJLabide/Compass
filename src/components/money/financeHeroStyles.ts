import type { CSSProperties } from "react";

export const FINANCE_HERO_BACKGROUND_IMAGE =
  "radial-gradient(ellipse at 68% 28%, #1e6a4e 0%, #114c39 42%, #0b3328 100%)"; // taste-skill-ignore

export const FINANCE_HERO_BACKGROUND_STYLE = {
  backgroundImage: FINANCE_HERO_BACKGROUND_IMAGE,
} satisfies CSSProperties;

export const FINANCE_HERO_CARD_CLASS =
  "relative isolate overflow-hidden rounded-2xl bg-[#0b3328] p-5 text-white sm:p-7";

const BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60";

/** The main button on the green block. */
export const GREEN_PRIMARY_BUTTON_CLASS = `${BUTTON_CLASS} bg-[#78d9a8] px-6 text-[#0b3328] hover:bg-[#64c892]`;

/** The quiet button beside it. */
export const GREEN_QUIET_BUTTON_CLASS = `${BUTTON_CLASS} border border-[#78d9a8]/25 bg-[#164736] px-5 text-white hover:bg-[#1a5540]`;
