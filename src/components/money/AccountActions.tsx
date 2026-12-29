import { Pencil, Star, Trash2 } from "lucide-react";

import RowMenu from "@/components/ui/RowMenu";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

export interface AccountTransferAction {
  label: string;
  /** Includes the account name, because several cards show the same label. */
  ariaLabel: string;
  onClick: () => void;
}

/** What can be done with an account, under its card. */
export default function AccountActions({
  name,
  transferActions,
  isDefaultWallet,
  onEdit,
  onSetDefault,
  onDelete,
}: {
  name: string;
  transferActions: AccountTransferAction[];
  isDefaultWallet: boolean;
  onEdit: () => void;
  /** Only cash accounts can be the default wallet. */
  onSetDefault?: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="mt-3 flex items-center gap-2">
      <div className="flex min-w-0 flex-1 flex-wrap gap-2">
        {transferActions.map(({ label, ariaLabel, onClick }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            aria-label={ariaLabel}
            className={CARD_BUTTON_CLASS}
          >
            {label}
          </button>
        ))}
      </div>
      <RowMenu
        name={name}
        actions={[
          { label: "Edit", Icon: Pencil, onSelect: onEdit, opensDialog: true },
          ...(onSetDefault && !isDefaultWallet
            ? [{ label: "Make default wallet", Icon: Star, onSelect: onSetDefault }]
            : []),
          {
            label: "Delete",
            Icon: Trash2,
            onSelect: onDelete,
            danger: true,
            opensDialog: true,
            // New entries always need the default wallet to exist.
            disabled: isDefaultWallet,
          },
        ]}
      />
    </div>
  );
}
