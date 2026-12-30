"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type QuickCaptureValue = { open: boolean; setOpen: (open: boolean) => void };

const QuickCaptureContext = createContext<QuickCaptureValue | null>(null);

/** Shared so the phone's tab bar and the sidebar open the same dialog. */
export function QuickCaptureProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const value = useMemo(() => ({ open, setOpen }), [open]);
  return (
    <QuickCaptureContext.Provider value={value}>{children}</QuickCaptureContext.Provider>
  );
}

export function useQuickCapture(): QuickCaptureValue {
  const value = useContext(QuickCaptureContext);
  if (!value) {
    throw new Error("useQuickCapture must be used inside QuickCaptureProvider");
  }
  return value;
}
