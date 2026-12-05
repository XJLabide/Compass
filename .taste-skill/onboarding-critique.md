# Nutrition onboarding critique

## Round 1

### Seen in one second

The setup is a six-step flow. The first two steps create the Compass profile; the last four define and review Nutrition targets. The previous goal and activity screens used tall option cards, and the activity screen showed unexplained multipliers such as `1.375×` before the user had seen how they affected the estimate.

### Idea

Keep the existing Compass dark surfaces and cyan accent. Give every step a short label, make related options scan as compact radio rows, and explain the activity factor alongside the calculation where it has context. Keep the target values editable and the action buttons visible while the content scrolls.

### Live thing

The onboarding dialog now names the current step and section, separates the scrollable form from its action footer, and uses compact grouped rows for goals, approaches, and typical activity. Step 5 says the activity choice sets the factor for the estimate and does not require daily logging. Step 6 presents resting estimate, activity factor, estimated maintenance, and goal adjustment as separate rows before the editable target fields. Height and weight retain independent unit toggles with larger touch targets.

### Layout words by section

- **Profile:** display name, global display units, and a note that height and weight units can be changed independently later.
- **Preferences:** timezone context, detected timezone action, and reporting currency.
- **Nutrition goal:** goal choices first, followed by the calorie approach choices that apply to that goal.
- **Your details:** age and equation sex, then separate height and weight controls with their own unit selectors.
- **Typical activity:** a typical-week question with five compact choices and no unexplained factors.
- **Review targets:** goal summary, four-line estimate breakdown, editable calories and macros, then a persistent Start today action.

### Scores

- First-second understanding: **4/5** — the section and step are clear, though the six-step count is still a lot to process at once.
- Scanability: **4/5** — grouped rows are shorter and easier to compare; descriptions remain available without opening a detail view.
- Mobile usability: **4/5** — all choices fit in the reviewed 390px views for the goal and activity steps; target values remain reachable above the fixed footer.
- Visual fit: **4/5** — preserves Compass surfaces, color, and system type while reducing card weight.
- Calculation confidence: **4/5** — the activity factor and adjustment are now visible in context, though users may still want a plain-language explanation of how to evaluate an estimate over time.

### Screenshot audit

- The question on each step is answered by its main heading and first control group.
- Choice lists share the dialog's content edges. The target breakdown and fields use the same column edges at each width.
- Cyan is reserved for selected states and the primary action; selected options are distinct without relying on color alone because their radio state also changes.
- For the sample inputs shown, BMR rounds to 1,672 kcal/day; multiplying by 1.375 gives maintenance of 2,299 kcal/day; a 10% deficit rounds to a 2,069 kcal/day target. These displayed values agree.
- The rounded macros shown (135g protein, 253g carbohydrate, 57g fat) total 2,065 kcal, a 4 kcal difference from the displayed calorie target because each macro is rounded to whole grams. The targets remain editable.
- No repeated calculation inputs conflict. The selected goal and approach are repeated on the review step as a compact summary.
- At 390px, app navigation stays behind the dimmed onboarding layer; the dialog keeps the primary action visible, and all five activity choices fit in the viewport.

### Caps applied

- Kept the existing brand palette and system typography.
- Avoided decorative gradients, blur, oversized shadows, and new illustration assets.
- Kept one primary action per step and retained a visible Back action after setup begins.
- Used concise descriptions and showed calculation detail only on the review step.

### Top three problems

1. The flow still has six steps; preferences are not nutrition-specific, but are part of required profile setup.
2. Mifflin–St Jeor and “activity factor” are still technical terms. The review shows their role, but a short expandable explanation could make the estimate easier to trust.
3. The setup still relies on users choosing a typical week. It does not adapt targets to each day’s actual activity, by design, so that choice should remain understandable and editable later.

## Review evidence

The redesigned flow was captured at 1440px, 768px, and 390px widths. All six steps were visually reviewed at those widths. The baseline `inspect.mjs` run could not start Chrome in this environment; the before-state reference is the user-provided Step 5 screenshot in `.taste-skill/before-activity-step.png`.
