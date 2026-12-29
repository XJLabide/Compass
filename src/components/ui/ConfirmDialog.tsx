"use client";

import { useEffect, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import clsx from "clsx";

import { useBodyScrollLock } from "@/lib/ui/useBodyScrollLock";

/**
 * In-app confirmation modal, over a dimmed backdrop: from the bottom on
 * phones, centred from 768px. Replaces `window.confirm()` calls so prompts match the app's
 * theme and don't trigger the OS-default alert UI.
 *
 * Controlled component — the parent owns `open` and handles open/close via
 * `onCancel` / `onConfirm` callbacks.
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
  // Esc to cancel
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  useBodyScrollLock(open);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      aria-describedby={description || children ? "confirm-desc" : undefined}
      className="ui-modal-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/65 backdrop-blur md:items-center md:p-4"
      onClick={busy ? undefined : onCancel}
    >
      <div
        className="ui-centered-panel w-full max-w-xl overflow-hidden rounded-t-2xl bg-[#1b1b1e] shadow-2xl md:max-w-sm md:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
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
            <h2
              id="confirm-title"
              className="text-base font-semibold text-white"
            >
              {title}
            </h2>
            {children ? (
              <div id="confirm-desc" className="mt-2">
                {children}
              </div>
            ) : description ? (
              <p
                id="confirm-desc"
                className="mt-1 text-sm leading-relaxed text-neutral-400"
              >
                {description}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="ui-pressable h-11 rounded-full bg-[#2a2a2e] px-5 text-sm font-semibold text-white hover:bg-[#343438] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            autoFocus
            className={clsx(
              "ui-pressable h-11 rounded-full px-5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50",
              tone === "danger"
                ? "bg-red-600 text-white hover:brightness-110"
                : "bg-accent text-neutral-900 hover:brightness-110",
            )}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
