export interface AccountTransferAction {
  label: string;
  /** Includes the account name, because several cards show the same label. */
  ariaLabel: string;
  onClick: () => void;
}

/** Transfer shortcuts shown under an account card, beside its edit and delete actions. */
export default function AccountTransferActions({ actions }: { actions: AccountTransferAction[] }) {
  if (actions.length === 0) return null;
  return (
    <div className="mr-auto flex flex-wrap gap-1.5">
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          onClick={action.onClick}
          aria-label={action.ariaLabel}
          className="inline-flex h-11 items-center justify-center rounded-lg px-2 text-xs font-medium text-neutral-200 transition-colors hover:bg-neutral-900 hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}
