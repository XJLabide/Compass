import type { FormEvent } from "react";

import { InlineError } from "@/components/ui/Card";
import { SelectField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import type { BudgetDoc } from "@/lib/db/types";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

export interface BudgetDraft {
  mode: BudgetDoc["mode"];
  /** As typed, in major units. */
  amount: string;
  startDate: string;
  endDate: string;
}

/** Creates or changes the current budget. The page saves it. */
export default function BudgetDialog({
  open,
  onOpenChange,
  isNew,
  draft,
  onChange,
  currency,
  saving,
  error,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isNew: boolean;
  draft: BudgetDraft;
  onChange: (change: Partial<BudgetDraft>) => void;
  currency: string;
  saving: boolean;
  error: string | null;
  onSubmit: (event: FormEvent) => void;
}) {
  const isMonthly = draft.mode === "monthly";
  const dateClass =
    "cashflow-date-input [color-scheme:dark] disabled:cursor-not-allowed disabled:opacity-60";
  return (
    <PageDialog
      open={open}
      onOpenChange={onOpenChange}
      title={isNew ? "Create budget" : "Edit budget"}
      description="A rough number is fine. You can change it any time."
    >
      <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
        <PageDialogBody>
          <div className="space-y-4 pt-1">
            <TextField
              id="budget-amount"
              label="Budget"
              unit={currency}
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              required
              placeholder="0.00"
              className="tabular-nums"
              value={draft.amount}
              onChange={(event) => onChange({ amount: event.target.value })}
            />
            <SelectField
              id="budget-mode"
              label="Period"
              value={draft.mode}
              onChange={(event) => onChange({ mode: event.target.value as BudgetDoc["mode"] })}
            >
              <option value="allowance">Allowance cycle</option>
              <option value="monthly">Monthly</option>
            </SelectField>
            <div className="grid grid-cols-2 gap-3">
              <TextField
                id="budget-start"
                label="Start"
                type="date"
                disabled={isMonthly}
                className={dateClass}
                value={draft.startDate}
                onChange={(event) => onChange({ startDate: event.target.value })}
              />
              <TextField
                id="budget-end"
                label="End"
                type="date"
                disabled={isMonthly}
                className={dateClass}
                value={draft.endDate}
                onChange={(event) => onChange({ endDate: event.target.value })}
              />
            </div>
            {isMonthly ? (
              <p className="text-sm text-neutral-400">
                A monthly budget runs from the first to the last day of this month.
              </p>
            ) : null}
          </div>
        </PageDialogBody>
        <PageDialogFooter>
          <button type="submit" disabled={saving} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
            {saving ? "Saving..." : "Save budget"}
          </button>
          <InlineError>{error}</InlineError>
        </PageDialogFooter>
      </form>
    </PageDialog>
  );
}
