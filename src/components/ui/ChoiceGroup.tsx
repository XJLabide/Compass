import Choice from "@/components/ui/Choice";
import { FIELD_LABEL_CLASS } from "@/components/ui/Field";

/** A labelled row of pills where one is always chosen. */
export default function ChoiceGroup<Id extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: Id; label: string }[];
  value: Id;
  onChange: (id: Id) => void;
}) {
  return (
    <div role="group" aria-label={label} className="space-y-2">
      <p aria-hidden="true" className={FIELD_LABEL_CLASS}>
        {label}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Choice
            key={option.id}
            selected={option.id === value}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </Choice>
        ))}
      </div>
    </div>
  );
}
