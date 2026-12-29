"use client";

import { useEffect, useState } from "react";

/**
 * How much of the page's bottom the on-screen keyboard covers, in pixels.
 *
 * An iPhone draws its keyboard over the page, so anything fixed to the bottom
 * ends up behind it. Browsers that shrink the page instead report 0.
 */
export function useKeyboardInset(enabled: boolean): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!enabled || !viewport) return;
    const update = () => {
      // Pinch zoom also shrinks the visible area, but there is no keyboard then.
      const covered =
        viewport.scale > 1.01
          ? 0
          : window.innerHeight - viewport.height - viewport.offsetTop;
      setInset(Math.max(0, Math.round(covered)));
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      setInset(0);
    };
  }, [enabled]);

  return inset;
}
