"use client";

import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle } from "lucide-react";
import clsx from "clsx";

/**
 * Asks before something is lost: from the bottom on phones, centred from
 * 768px. It can open over a page or over another dialog.
 *
 * Controlled: the parent owns `open` and closes it from `onCancel` and
 * `onConfirm`.
 */
export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  /** Default "Confirm". Use this for the affirmative action verb ("Delete", "Discard"). */
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" turns the confirm button red; "default" keeps it accent-cyan. */
  tone?: "danger" | "default";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const BUTTON_CLASS =
  "ui-pressable h-11 rounded-full px-5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50";

export default function ConfirmDialog({
  open,
  title,
  description,
  children,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "default",
  busy,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const hasDetails = Boolean(children || description);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onCancel();
      }}
    >
      <Dialog.Portal>
        {/* Centred by the overlay, so the panel is free to animate. */}
        <Dialog.Overlay className="ui-modal-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/65 backdrop-blur md:items-center md:p-4">
          <Dialog.Content
            {...(hasDetails ? {} : { "aria-describedby": undefined })}
            className="ui-centered-panel w-full max-w-xl overflow-hidden rounded-t-2xl bg-[#1b1b1e] shadow-2xl focus:outline-none md:max-w-sm md:rounded-2xl"
          >
            <div className="flex items-start gap-3 p-5">
              <div
                className={clsx(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                  tone === "danger"
                    ? "bg-red-500/15 text-red-300"
                    : "bg-accent/15 text-accent",
                )}
              >
                <AlertTriangle aria-hidden className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <Dialog.Title className="break-words text-base font-semibold text-white">
                  {title}
                </Dialog.Title>
                {children ? (
                  <Dialog.Description asChild>
                    <div className="mt-2">{children}</div>
                  </Dialog.Description>
                ) : description ? (
                  <Dialog.Description className="mt-1 text-sm leading-relaxed text-neutral-400">
                    {description}
                  </Dialog.Description>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                className={clsx(BUTTON_CLASS, "bg-[#2a2a2e] text-white hover:bg-[#343438]")}
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={busy}
                autoFocus
                className={clsx(
                  BUTTON_CLASS,
                  "hover:brightness-110",
                  tone === "danger" ? "bg-red-600 text-white" : "bg-accent text-neutral-900",
                )}
              >
                {busy ? "Working…" : confirmLabel}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
