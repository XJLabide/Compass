# Compass Nutrition onboarding

## Inventory

- Compass is a private, single-owner daily follow-through app; onboarding runs once for a new profile.
- People may already have a profile but still need nutrition setup.
- The setup must complete before the app starts the shared active day.
- Profile display units default the measurement entry but height and weight must remain independently selectable.
- Nutrition goals include fat loss, maintenance, muscle gain, strength, and recomposition.
- The approach choices are the user's calorie goal: deficit, maintenance, or gain.
- Mifflin–St Jeor estimates resting energy from equation sex, age, height, and weight.
- The selected activity factor estimates maintenance for a typical week.
- Calorie and macro targets are estimates and stay editable.
- Completing setup saves the targets, starts today, and opens Nutrition.
- The main device is a phone; the same flow must remain comfortable on desktop.

## Screen question

Can I set a daily Nutrition baseline I understand, trust, and can finish without extra guesswork?

## Block order

1. Name and display units.
2. Timezone and reporting currency.
3. Goal and calorie approach.
4. Age, equation sex, height, and weight with independent units.
5. Typical activity factor, clearly described as the normal-week baseline.
6. Calculation breakdown, editable targets, and Start today.

## Design decision

This is a component redesign inside the existing Compass app. Keep the current dark neutral surfaces,
cyan accent, system type, and brand mark. Do not deal a new app style; make the existing flow feel
like Compass and reduce reading and scrolling in its choice steps. The user-provided Step 5 screenshot
is the before reference. The `inspect.mjs` baseline could not start Chrome in this environment; the
live Nutrition screen was read in the in-app browser, and the onboarding before state came from the
user's screenshots.
