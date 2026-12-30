"use client";

import { useEffect, useSyncExternalStore } from "react";

let hiders = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Hides the phone's tab bar while `active`, for a screen with its own bar there. */
export function useHideTabBar(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    hiders += 1;
    notify();
    return () => {
      hiders -= 1;
      notify();
    };
  }, [active]);
}

export function useIsTabBarHidden(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => hiders > 0,
    () => false,
  );
}
