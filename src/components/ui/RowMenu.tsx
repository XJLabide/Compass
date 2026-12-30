"use client";

import { useRef, type ComponentType } from "react";
import { MoreHorizontal } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export interface RowAction {
  label: string;
  Icon: ComponentType<{ className?: string }>;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Runs once the menu is gone, so the dialog can take the focus. */
  opensDialog?: boolean;
  testId?: string;
}

/** One full-size button for everything a row can do besides its main tap. */
export default function RowMenu({
  name,
  actions,
}: {
  /** The row's name, for "More for Pay rent". */
  name: string;
  actions: RowAction[];
}) {
  const afterClose = useRef<(() => void) | null>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`More for ${name}`}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white data-[state=open]:bg-white/10 data-[state=open]:text-white"
      >
        <MoreHorizontal aria-hidden="true" className="h-5 w-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          const open = afterClose.current;
          if (!open) return;
          afterClose.current = null;
          event.preventDefault();
          open();
        }}
        className="min-w-44 rounded-2xl border-white/10 bg-[#2a2a2e] p-1.5 text-neutral-100"
      >
        {actions.map(({ label, Icon, onSelect, danger, disabled, opensDialog, testId }, index) => (
          <DropdownMenuItem
            // Two board columns can share a name, so labels are not unique.
            key={`${index}-${label}`}
            disabled={disabled}
            data-testid={testId}
            onSelect={() => {
              if (opensDialog) afterClose.current = onSelect;
              else onSelect();
            }}
            className={cn(
              "min-h-11 cursor-pointer gap-3 rounded-lg px-3 text-sm focus:bg-white/10 focus:text-white",
              danger && "text-rose-300 focus:text-rose-200",
            )}
          >
            <Icon aria-hidden="true" />
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
