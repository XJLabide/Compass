import type { CSSProperties } from "react";

export const FINANCE_HERO_BACKGROUND_IMAGE =
  "radial-gradient(ellipse at 68% 28%, #1e6a4e 0%, #114c39 42%, #0b3328 100%)"; // taste-skill-ignore

export const FINANCE_HERO_BACKGROUND_STYLE = {
  backgroundImage: FINANCE_HERO_BACKGROUND_IMAGE,
} satisfies CSSProperties;

export const FINANCE_HERO_CARD_CLASS =
  "relative isolate overflow-hidden rounded-2xl bg-[#0b3328] p-5 text-white sm:p-7";
