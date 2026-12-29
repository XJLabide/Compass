"use client";

import type { CSSProperties, ReactNode } from "react";
import { X } from "lucide-react";

import { useKeyboardInset } from "@/lib/ui/useKeyboardInset";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * The dialog for every page: from the bottom on phones, centred from 768px.
 * The body scrolls while the title and footer stay in view, above the phone
 * keyboard. Its content unmounts on close, so it reopens fresh.
 */
export default function PageDialog({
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
  const keyboardInset = useKeyboardInset(open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideCloseButton
        style={{ "--keyboard": `${keyboardInset}px` } as CSSProperties}
        onCloseAutoFocus={onCloseAutoFocus}
        className="ui-page-dialog flex max-h-[calc(90dvh-var(--keyboard))] w-full max-w-xl flex-col gap-0 overflow-hidden rounded-t-2xl border-0 bg-[#1b1b1e] p-0 focus:outline-none md:max-h-[90dvh] md:rounded-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-4 pb-3 pt-3 sm:px-6 sm:pt-5">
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

export function PageDialogBody({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5 sm:px-6">{children}</div>
  );
}

export function PageDialogFooter({ children }: { children: ReactNode }) {
  return (
    <div className="shrink-0 border-t border-white/10 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 md:py-4">{children}</div>
  );
}
