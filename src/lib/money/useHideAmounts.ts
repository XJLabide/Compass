"use client";

import { useState } from "react";

const STORAGE_KEY = "compass_finances_privacy_mode";

/** Whether amounts are masked, remembered on this device. */
export function useHideAmounts(): [boolean, () => void] {
  const [hidden, setHidden] = useState(
    () => typeof window !== "undefined" && localStorage.getItem(STORAGE_KEY) === "true",
  );
  const toggle = () => {
    localStorage.setItem(STORAGE_KEY, String(!hidden));
    setHidden(!hidden);
  };
  return [hidden, toggle];
}
