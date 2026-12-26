"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

/** Dialog shell for Today. Its content unmounts on close, so it reopens fresh. */
export default function TodayDialog({
  open,
  onOpenChange,
  title,
  description,
  onCloseAutoFocus,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onCloseAutoFocus?: (event: Event) => void;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideCloseButton
        onCloseAutoFocus={onCloseAutoFocus}
        className="flex max-h-[90dvh] max-w-xl flex-col gap-0 overflow-hidden rounded-2xl border-0 bg-[#1b1b1e] p-0 focus:outline-none"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-4 sm:px-6 sm:pt-5">
          <div className="pt-2">
            <DialogTitle className="text-xl leading-tight text-white">{title}</DialogTitle>
            <DialogDescription className="mt-1 text-sm text-neutral-400">
              {description}
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            <X className="h-5 w-5" />
          </DialogClose>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function TodayDialogBody({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 sm:px-6">{children}</div>
  );
}

export function TodayDialogFooter({ children }: { children: ReactNode }) {
  return (
    <div className="shrink-0 border-t border-white/10 px-5 py-4 sm:px-6">{children}</div>
  );
}
