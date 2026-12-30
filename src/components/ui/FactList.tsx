export interface Fact {
  label: string;
  value: string;
}

/** Keeps the facts that have a value. */
export function facts(items: [string, string | 0 | null | undefined][]): Fact[] {
  return items.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

/** Labelled values in two columns. */
export default function FactList({ items }: { items: Fact[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
      {items.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-sm text-neutral-400">{label}</dt>
          <dd className="break-words font-medium tabular-nums text-neutral-100">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
