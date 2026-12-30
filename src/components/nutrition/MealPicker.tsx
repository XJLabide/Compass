import Choice from "@/components/ui/Choice";
import { FIELD_LABEL_CLASS } from "@/components/ui/Field";
import { MEALS, type MealCategory } from "@/lib/nutrition/meals";

export default function MealPicker({
  value,
  onChange,
}: {
  value: MealCategory;
  onChange: (meal: MealCategory) => void;
}) {
  return (
    <div role="group" aria-label="Meal" className="space-y-2">
      <p aria-hidden="true" className={FIELD_LABEL_CLASS}>
        Meal
      </p>
      <div className="flex flex-wrap gap-2">
        {MEALS.map(({ key, label }) => (
          <Choice key={key} selected={value === key} onClick={() => onChange(key)}>
            {label}
          </Choice>
        ))}
      </div>
    </div>
  );
}
