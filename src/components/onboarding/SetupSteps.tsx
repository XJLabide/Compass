import type { ReactNode } from "react";

import TargetInput from "@/components/settings/TargetInput";
import TimezoneSelect from "@/components/settings/TimezoneSelect";
import type { NutritionOnboardingData } from "@/components/onboarding/useNutritionOnboardingState";
import Block from "@/components/ui/Block";
import { InlineError } from "@/components/ui/Card";
import ChoiceCard from "@/components/ui/ChoiceCard";
import ChoiceGroup from "@/components/ui/ChoiceGroup";
import { FIELD_LABEL_CLASS, SelectField, TextField } from "@/components/ui/Field";
import type { UnitSystem } from "@/lib/db/types";
import { REPORTING_CURRENCY_OPTIONS } from "@/lib/money/currency";
import {
  isPlausibleHeightCm,
  isPlausibleWeightKg,
  MAX_HEIGHT_CM,
  MAX_WEIGHT_KG,
  MIN_HEIGHT_CM,
  MIN_WEIGHT_KG,
} from "@/lib/nutrition/measurements";
import {
  getNutritionApproaches,
  NUTRITION_GOALS,
  type NutritionActivityLevel,
  type NutritionHeightUnit,
  type NutritionMacroTargets,
  type NutritionSexForEquation,
  type NutritionTargetValues,
  type NutritionWeightUnit,
} from "@/lib/nutrition/targets";

type Change = (patch: Partial<NutritionOnboardingData>) => void;
type ChangeTarget = (field: keyof NutritionMacroTargets, value: number) => void;

const KG_PER_LB = 0.45359237;

const UNIT_SYSTEMS: { id: UnitSystem; label: string }[] = [
  { id: "metric", label: "Metric (kg, cm)" },
  { id: "imperial", label: "Imperial (lb, ft)" },
];
const SEXES: { id: NutritionSexForEquation; label: string }[] = [
  { id: "female", label: "Female" },
  { id: "male", label: "Male" },
];
const HEIGHT_UNITS: { id: NutritionHeightUnit; label: string }[] = [
  { id: "cm", label: "cm" },
  { id: "ft_in", label: "ft + in" },
];
const WEIGHT_UNITS: { id: NutritionWeightUnit; label: string }[] = [
  { id: "kg", label: "kg" },
  { id: "lb", label: "lb" },
];
const ACTIVITY_LEVELS: { value: NutritionActivityLevel; label: string; description: string }[] = [
  {
    value: "sedentary",
    label: "Mostly sitting",
    description: "Little planned exercise.",
  },
  {
    value: "low_active",
    label: "Lightly active",
    description: "Walking, and 1 to 3 active days a week.",
  },
  {
    value: "active",
    label: "Active",
    description: "Regular movement, or 3 to 5 workouts a week.",
  },
  {
    value: "very_active",
    label: "Very active",
    description: "Training or activity 6 to 7 days a week.",
  },
  {
    value: "extra_active",
    label: "Extra active",
    description: "Physical work plus hard training.",
  },
];

/** The question a step asks. Its heading takes the focus when the step opens. */
function Question({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3
        tabIndex={-1}
        data-step-heading
        className="text-[26px] font-semibold leading-tight tracking-tight text-white outline-none"
      >
        {title}
      </h3>
      <p className="mt-1.5 text-neutral-400">{children}</p>
    </div>
  );
}

function OptionList<T extends string>({
  label,
  options,
  value,
  onSelect,
}: {
  label: string;
  options: readonly { value: T; label: string; description: string }[];
  value: T | null;
  onSelect: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="space-y-2">
      {options.map((option) => (
        <ChoiceCard
          key={option.value}
          name={option.label}
          description={option.description}
          selected={option.value === value}
          onClick={() => onSelect(option.value)}
        />
      ))}
    </div>
  );
}

export function ProfileStep({
  data,
  onChange,
  onUnitChange,
}: {
  data: NutritionOnboardingData;
  onChange: Change;
  onUnitChange: (unitSystem: UnitSystem) => void;
}) {
  return (
    <>
      <Question title="What should we call you?">
        Six short steps. You can change everything later in Settings.
      </Question>
      <TextField
        id="setup-name"
        label="Name"
        autoComplete="given-name"
        maxLength={80}
        value={data.displayName}
        onChange={(event) => onChange({ displayName: event.target.value })}
      />
      <ChoiceGroup
        label="Units"
        options={UNIT_SYSTEMS}
        value={data.unitSystem}
        onChange={onUnitChange}
      />
    </>
  );
}

export function PreferencesStep({
  data,
  onChange,
}: {
  data: NutritionOnboardingData;
  onChange: Change;
}) {
  return (
    <>
      <Question title="Where are you?">
        Your timezone decides when a day ends. Your currency is used for totals in Finances.
      </Question>
      <div>
        <label htmlFor="setup-timezone" className={`${FIELD_LABEL_CLASS} mb-2`}>
          Timezone
        </label>
        <TimezoneSelect
          id="setup-timezone"
          value={data.timezone}
          onChange={(timezone) => onChange({ timezone })}
        />
      </div>
      <SelectField
        id="setup-currency"
        label="Reporting currency"
        value={data.currency}
        onChange={(event) => onChange({ currency: event.target.value })}
      >
        {REPORTING_CURRENCY_OPTIONS.map((currency) => (
          <option key={currency} value={currency}>
            {currency}
          </option>
        ))}
      </SelectField>
    </>
  );
}

export function GoalStep({ data, onChange }: { data: NutritionOnboardingData; onChange: Change }) {
  return (
    <>
      <Question title="What do you want to work toward?">
        This sets your daily calories and protein.
      </Question>
      <OptionList
        label="Nutrition goal"
        options={NUTRITION_GOALS}
        value={data.nutritionGoal}
        onSelect={(nutritionGoal) => onChange({ nutritionGoal, nutritionApproach: null })}
      />
      {data.nutritionGoal ? (
        <div className="space-y-3">
          <h4 className="text-xl font-semibold text-white">How fast?</h4>
          <OptionList
            label="Calorie approach"
            options={getNutritionApproaches(data.nutritionGoal)}
            value={data.nutritionApproach}
            onSelect={(nutritionApproach) => onChange({ nutritionApproach })}
          />
        </div>
      ) : null}
    </>
  );
}

const NUMBER = { type: "number", inputMode: "decimal", className: "tabular-nums" } as const;

export function DetailsStep({
  data,
  ageYears,
  hasAge,
  heightCm,
  weightKg,
  onChange,
  onHeightUnitChange,
  onWeightUnitChange,
}: {
  data: NutritionOnboardingData;
  ageYears: number;
  hasAge: boolean;
  heightCm: number;
  weightKg: number;
  onChange: Change;
  onHeightUnitChange: (unit: NutritionHeightUnit) => void;
  onWeightUnitChange: (unit: NutritionWeightUnit) => void;
}) {
  const isAgeValid = hasAge && ageYears <= 120;
  const hasHeight = Boolean(
    data.heightUnit === "cm"
      ? data.heightCmInput.trim()
      : data.heightFeetInput.trim() || data.heightInchesInput.trim(),
  );
  const isKg = data.weightUnit === "kg";
  const minWeight = isKg ? MIN_WEIGHT_KG : Math.round(MIN_WEIGHT_KG / KG_PER_LB);
  const maxWeight = isKg ? MAX_WEIGHT_KG : Math.round(MAX_WEIGHT_KG / KG_PER_LB);
  return (
    <>
      <Question title="A few details about you">
        They are only used to estimate how much you burn in a day.
      </Question>
      <div>
        <TextField
          id="setup-age"
          label="Age"
          unit="years"
          {...NUMBER}
          inputMode="numeric"
          min={1}
          max={120}
          step={1}
          value={data.ageYears}
          onChange={(event) => onChange({ ageYears: event.target.value })}
        />
        <InlineError>
          {data.ageYears.trim() && !isAgeValid ? "Enter a whole age from 1 to 120." : null}
        </InlineError>
      </div>
      {isAgeValid && ageYears < 19 ? (
        <p className="text-sm text-neutral-300">
          Compass can estimate targets from age 19. Next, enter the ones you already use.
        </p>
      ) : null}
      {isAgeValid && ageYears >= 19 ? (
        <>
          <ChoiceGroup
            label="Sex, for the estimate"
            options={SEXES}
            // Nothing is chosen for the person.
            value={data.sexForEquation ?? ("" as NutritionSexForEquation)}
            onChange={(sexForEquation) => onChange({ sexForEquation })}
          />
          <div className="space-y-3">
            {data.heightUnit === "cm" ? (
              <TextField
                id="setup-height"
                label="Height"
                unit="cm"
                {...NUMBER}
                min={MIN_HEIGHT_CM}
                max={MAX_HEIGHT_CM}
                step={0.1}
                value={data.heightCmInput}
                onChange={(event) => onChange({ heightCmInput: event.target.value })}
              />
            ) : (
              <div role="group" aria-label="Height" className="grid grid-cols-2 gap-3">
                <TextField
                  id="setup-feet"
                  label="Height, feet"
                  {...NUMBER}
                  min={3}
                  max={8}
                  step={1}
                  value={data.heightFeetInput}
                  onChange={(event) => onChange({ heightFeetInput: event.target.value })}
                />
                <TextField
                  id="setup-inches"
                  label="Inches"
                  {...NUMBER}
                  min={0}
                  max={11}
                  step={0.1}
                  value={data.heightInchesInput}
                  onChange={(event) => onChange({ heightInchesInput: event.target.value })}
                />
              </div>
            )}
            <InlineError>
              {hasHeight && !isPlausibleHeightCm(heightCm)
                ? data.heightUnit === "cm"
                  ? `Enter a height from ${MIN_HEIGHT_CM} to ${MAX_HEIGHT_CM} cm.`
                  : "Enter a height from about 3 to 8 feet."
                : null}
            </InlineError>
            <ChoiceGroup
              label="Height in"
              options={HEIGHT_UNITS}
              value={data.heightUnit}
              onChange={onHeightUnitChange}
            />
          </div>
          <div className="space-y-3">
            <TextField
              id="setup-weight"
              label="Current weight"
              unit={data.weightUnit}
              {...NUMBER}
              min={minWeight}
              max={maxWeight}
              step={0.1}
              value={data.weightInput}
              onChange={(event) => onChange({ weightInput: event.target.value })}
            />
            <InlineError>
              {data.weightInput.trim() && !isPlausibleWeightKg(weightKg)
                ? `Enter a weight from ${minWeight} to ${maxWeight} ${data.weightUnit}.`
                : null}
            </InlineError>
            <ChoiceGroup
              label="Weight in"
              options={WEIGHT_UNITS}
              value={data.weightUnit}
              onChange={onWeightUnitChange}
            />
          </div>
        </>
      ) : null}
    </>
  );
}

export function ActivityStep({
  data,
  onChange,
}: {
  data: NutritionOnboardingData;
  onChange: Change;
}) {
  return (
    <>
      <Question title="What is a usual week like?">Pick the closest one.</Question>
      <OptionList
        label="Usual activity"
        options={ACTIVITY_LEVELS}
        value={data.activityLevel}
        onSelect={(activityLevel) => onChange({ activityLevel })}
      />
    </>
  );
}

export function ManualTargetsStep({
  targets,
  onCommit,
}: {
  targets: NutritionMacroTargets;
  onCommit: ChangeTarget;
}) {
  return (
    <>
      <Question title="Your daily targets">Enter the ones you already use.</Question>
      <TargetFields targets={targets} onCommit={onCommit} />
    </>
  );
}

export function ReviewStep({
  data,
  targets,
  targetsValid,
  calculation,
  calculationError,
  isManual,
  onCommit,
}: {
  data: NutritionOnboardingData;
  targets: NutritionMacroTargets | null;
  targetsValid: boolean;
  calculation: NutritionTargetValues | null;
  calculationError: string | null;
  isManual: boolean;
  onCommit: ChangeTarget;
}) {
  const goal = NUTRITION_GOALS.find(({ value }) => value === data.nutritionGoal)?.label;
  const approach = data.nutritionGoal
    ? getNutritionApproaches(data.nutritionGoal).find(
        ({ value }) => value === data.nutritionApproach,
      )?.label
    : undefined;
  const activity = ACTIVITY_LEVELS.find(({ value }) => value === data.activityLevel)?.label;
  const percent = calculation?.calorieAdjustmentPercent ?? 0;
  const height =
    data.heightUnit === "cm"
      ? `${data.heightCmInput} cm`
      : `${data.heightFeetInput} ft ${data.heightInchesInput} in`;
  return (
    <>
      <Question title="Your daily targets">
        {isManual
          ? "These are the targets you entered."
          : "A starting point. Change any number before you finish."}
      </Question>
      {targets && targetsValid ? (
        <Block labelledBy="setup-calories">
          <h4 id="setup-calories" className="font-medium">
            {[goal, approach].filter(Boolean).join(", ")}
          </h4>
          <p className="mt-1 text-lg font-medium">
            <span className="mr-2 text-[56px] font-semibold leading-none tracking-tight tabular-nums">
              {Math.round(targets.calorieTargetKcal).toLocaleString()}
            </span>
            kcal a day
          </p>
        </Block>
      ) : null}
      {targets ? <TargetFields targets={targets} onCommit={onCommit} /> : null}
      <InlineError>
        {calculationError
          ? "Couldn't work out your targets from these details. Go back and check them."
          : targets && !targetsValid
            ? "Every target needs a number above zero."
            : null}
      </InlineError>
      {calculation && !isManual ? (
        <div className="rounded-2xl bg-[#18181a] p-4">
          <h4 className="font-semibold text-white">How we got there</h4>
          <ul className="mt-2 divide-y divide-white/10 text-sm">
            {[
              ["At rest you burn about", `${calculation.bmrCaloriesKcal.toLocaleString()} kcal`],
              ["Your activity", `${activity} (×${calculation.activityFactor})`],
              [
                "To stay the same weight",
                `${calculation.maintenanceCaloriesKcal.toLocaleString()} kcal`,
              ],
              [
                "For your goal",
                percent === 0 ? "No change" : `${Math.abs(percent)}% ${percent < 0 ? "less" : "more"}`,
              ],
            ].map(([label, value]) => (
              <li key={label} className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="text-neutral-400">{label}</span>
                <span className="text-right tabular-nums text-neutral-100">{value}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-neutral-400">
            Worked out with the Mifflin–St Jeor formula from age {data.ageYears},{" "}
            {data.sexForEquation}, height {height}, and weight {data.weightInput} {data.weightUnit}.
          </p>
        </div>
      ) : null}
    </>
  );
}

function TargetFields({
  targets,
  onCommit,
}: {
  targets: NutritionMacroTargets;
  onCommit: ChangeTarget;
}) {
  const fields = [
    ["calorieTargetKcal", "Daily calories", "kcal", 0, 20_000],
    ["proteinTargetG", "Daily protein", "g", 1, 500],
    ["carbTargetG", "Daily carbs", "g", 1, 1000],
    ["fatTargetG", "Daily fat", "g", 1, 500],
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-3">
      {fields.map(([field, label, unit, min, max]) => (
        <TargetInput
          key={field}
          id={`setup-${field}`}
          label={label}
          unit={unit}
          min={min}
          max={max}
          value={targets[field]}
          onCommit={(value) => onCommit(field, value)}
        />
      ))}
    </div>
  );
}
