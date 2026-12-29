import { TextField } from "@/components/ui/Field";

export interface FoodDraft {
  name: string;
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
}

export const EMPTY_FOOD: FoodDraft = {
  name: "",
  calories: "",
  protein: "",
  carbs: "",
  fat: "",
};

const NUMBERS = [
  { key: "calories", label: "Calories", unit: "kcal" },
  { key: "protein", label: "Protein", unit: "g" },
  { key: "carbs", label: "Carbs", unit: "g" },
  { key: "fat", label: "Fat", unit: "g" },
] as const;

/** A food's name, calories and macros, for logging it or saving it. */
export default function FoodFields({
  idPrefix,
  value,
  onChange,
  requireMacros = false,
}: {
  idPrefix: string;
  value: FoodDraft;
  onChange: (next: FoodDraft) => void;
  requireMacros?: boolean;
}) {
  return (
    <div className="space-y-4">
      <TextField
        id={`${idPrefix}-name`}
        label="Food name"
        required
        placeholder="e.g. Oatmeal"
        value={value.name}
        onChange={(event) => onChange({ ...value, name: event.target.value })}
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {NUMBERS.map(({ key, label, unit }) => (
          <TextField
            key={key}
            id={`${idPrefix}-${key}`}
            label={label}
            unit={unit}
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            required={requireMacros || key === "calories"}
            placeholder="0"
            className="tabular-nums"
            value={value[key]}
            onChange={(event) => onChange({ ...value, [key]: event.target.value })}
          />
        ))}
      </div>
    </div>
  );
}
