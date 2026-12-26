import type { CSSProperties } from "react";

/** The blue bold block: Compass itself (Today) and Nutrition. See DESIGN.md. */
export const BLUE_HERO_BACKGROUND_STYLE = {
  backgroundImage:
    "radial-gradient(ellipse at 68% 28%, #214e67 0%, #173c51 42%, #0e2b3c 100%)", // taste-skill-ignore
} satisfies CSSProperties;

/** Shape and colour only, for blocks and tiles that set their own padding. */
export const BLUE_HERO_BASE_CLASS =
  "relative isolate overflow-hidden rounded-2xl bg-[#0e2b3c] text-white";

export const BLUE_HERO_CARD_CLASS = `${BLUE_HERO_BASE_CLASS} p-5 sm:p-7`;

/** Decorative corner lines. Render each as an empty, aria-hidden div. */
export const BLUE_HERO_CORNER_LINE_CLASSES = [
  "pointer-events-none absolute right-0 top-0 h-[42%] w-[34%] rounded-bl-[3rem] border-b-[7px] border-l-[7px] border-[#1682a2]/30",
  "pointer-events-none absolute bottom-0 left-0 h-7 w-[29%] rounded-tr-[2.5rem] border-r-[7px] border-t-[7px] border-[#1682a2]/35",
  "pointer-events-none absolute bottom-0 right-[8%] h-7 w-[27%] rounded-tl-[2.5rem] border-l-[7px] border-t-[7px] border-[#1682a2]/35",
] as const;

const BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60";

export const BLUE_PRIMARY_BUTTON_CLASS = `${BUTTON_CLASS} bg-[#63d3ed] px-6 text-[#001821] hover:bg-[#52c5df]`;

/** Quiet button on the block or inside a dialog. */
export const QUIET_BUTTON_CLASS = `${BUTTON_CLASS} px-5 border border-white/15 bg-white/10 text-white hover:bg-white/15`;

/** Submit button in forms and dialogs. */
export const SUBMIT_BUTTON_CLASS = `${BUTTON_CLASS} bg-accent px-6 text-neutral-950 hover:bg-accent/85`;

/** Clearly visible but secondary, on the page or on a coloured block. */
export const SOLID_BUTTON_CLASS = `${BUTTON_CLASS} bg-[#202023] px-5 text-white hover:bg-[#2a2a2e]`;

/** The same secondary pill on a #18181a card, one shade lighter so it shows. */
export const CARD_BUTTON_CLASS = `${BUTTON_CLASS} shrink-0 bg-[#2a2a2e] px-4 text-white hover:bg-[#343438]`;
