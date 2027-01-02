"use client";

import { useState } from "react";

/**
 * True from the first time `value` is. Keeps starters on screen while the user
 * adds several, instead of taking them away after the first.
 */
export function useOnceTrue(value: boolean): boolean {
  const [wasTrue, setWasTrue] = useState(value);
  if (value && !wasTrue) setWasTrue(true);
  return value || wasTrue;
}
