import Card from "@/components/ui/Card";
import MeterRow from "@/components/ui/MeterRow";

export interface Upcoming {
  label: string;
  have: number;
  need: number;
  /** "weigh-ins" */
  unit: string;
}

/** What Home will show once there is enough to show, instead of empty charts. */
export default function StillToCome({ items }: { items: Upcoming[] }) {
  if (items.length === 0) return null;
  return (
    <Card id="still-to-come" title="Appears as you log">
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {items.map(({ label, have, need, unit }) => (
          <MeterRow
            key={label}
            label={label}
            value={`${have} of ${need} ${unit}`}
            share={have / need}
          />
        ))}
      </div>
    </Card>
  );
}
