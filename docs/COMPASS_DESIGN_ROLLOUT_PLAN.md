# Compass design rollout plan

One page pattern for every page, phone first. Written against commit `bcd7fc9` on 2026-12-29.

- Designs: [Compass single design pattern](https://claude.ai/artifact/1UZzMNMsDBZdWjS9vV1Mzm) (private). Start on its Phone page.
- Rules: [DESIGN.md](../DESIGN.md). Step 2 updates it with what the pattern adds.
- Status: part 1 (steps 0 to 13) is built and waits for a check on a real iPhone. Part 2 has started; its table says what is built.

## What we are fixing

Measured on the running app with sample data at 390px wide. "Small" means a control under 44px high. "Zooms" means a field with text under 16px, which makes an iPhone zoom in when it is tapped.

| Page | Controls | Small | Fields that zoom | Texts under 12px | Page height |
| --- | ---: | ---: | ---: | ---: | ---: |
| Today | 26 | 0 | 1 | 0 | 1,901px |
| Home | 12 | 8 | 0 | 36 | 3,263px |
| Nutrition | 4 | 3 | 1 | 0 | 1,562px |
| Nutrition history | 4 | 4 | 1 | 0 | 1,016px |
| Fitness | 27 | 2 | 3 | 19 | 1,870px |
| Running | 12 | 0 | 0 | 10 | 2,170px |
| Sports | 16 | 0 | 0 | 10 | 2,507px |
| Workout | 3 | 2 | 0 | 5 | 1,113px |
| Calendar | 9 | 9 | 0 | 0 | 844px |
| Projects | 5 | 5 | 1 | 0 | 852px |
| Goals | 11 | 6 | 0 | 0 | 1,248px |
| Todos | 39 | 39 | 3 | 5 | 992px |
| Routines | 425 | 413 | 1 | 108 | 2,359px |
| Finances | 19 | 12 | 1 | 2 | 1,479px |
| Transactions | 7 | 2 | 4 | 0 | 858px |
| Nori | 7 | 7 | 1 | 7 | 868px |
| Settings | 38 | 29 | 10 | 8 | 5,349px |
| Daily log | 16 | 0 | 6 | 0 | 844px |

No page scrolls sideways at 390, 360 or 320px. At 320px, 15 elements on Settings run past the right edge and are cut off.

Two phone bugs found along the way:

1. **The + button covers Nori's Send button.** `QuickCaptureFab` floats over the message box. Fixed in step 1.
2. **You cannot start or switch a Nori chat on a phone.** `ThreadList` is inside `hidden md:block` in `nori/page.tsx`. Fixed in step 4.

## Rules for every step

- One step is one pull request. The app works after each one, so you can stop anywhere.
- Restyle steps change looks and layout only. No stored data, no Firestore rules, no calculations.
- Nothing disappears. If the design leaves out something the page does today, it stays, in the new style.
- Phone is built and checked first, then desktop.

A step is done when all of these are true:

1. At 390, 360 and 320px: no sideways scroll, no control under 44px, no field text under 16px, no text under 12px.
2. The page works with no data, with sample data, and with long names.
3. With the keyboard open, the field in use and its button are both visible. Checked on a real iPhone, because browser tests cannot show this.
4. Keyboard focus is visible, and dialogs close with Escape.
5. Typecheck and lint pass, and no browser test fails that passed before.
6. It matches its phone design, then its desktop design.

## Decisions built into this plan

| Decision | Why |
| --- | --- |
| On phones, + moves to the middle of the tab bar | In reach of a thumb, and it covers nothing. The five tabs you chose all stay. |
| On desktop, + moves to the title row | It no longer covers cards. The floating button stays until the last page has the new title row. |
| Every dialog opens from the bottom on phones | Close and Save stay in reach. |
| Calendar still opens on Agenda on phones | That is today's behaviour. Month becomes dots with the chosen day listed below. |
| Settings shows one section at a time | It is over 5,000px long today. Links to a section keep working. |
| The Goals area "Habits" is shown as "Routines" | `DESIGN.md` already says so. The stored value `habits` does not change. |

## Part 1: restyle

### Step 0. Tests that can be trusted

Built. 20 desktop tests failed on the original code, for three reasons:

- 13 tests expected labels, buttons or behaviour that the app no longer has. They now test what the app does.
- 6 transfer tests were fine. They failed because a shared test database kept old rules. The test setup now loads the current rules every time.
- 1 found a real bug: on a fresh load, Calendar chose today's date from the device and ignored the profile's timezone. Fixed in `calendar/page.tsx`.

Two Calendar tests that only worked on desktop now run on phones too.

`tests/e2e/phone-layout.spec.ts` checks rule 1 on 18 pages at 390, 360 and 320px. It lists what each page still breaks. Each step empties the list for its page.

### Step 1. Quick capture in the tab bar

Built.

- `BottomTabBar.tsx`: add the + between Home and Nutrition.
- `QuickCaptureFab.tsx`: share its open state so the tab bar can open it. Hide the floating button below 768px. Its five forms (weight, mood, water, expense, todo) stay as they are.
- `MorningStep.tsx`: the pinned "Start my day" button no longer needs to leave room for the +.
- Tests: `daily-log.spec.ts` expects no + on Daily log, and `today.spec.ts` compares the positions of Start and +. Both change to match.

### Step 2. Shared parts, then Today and Daily log

Built, in `src/components/ui/`. Tabs and charts are not built yet: each comes with the first page that needs it, tabs in step 3 and charts in step 5.

This also fixed two older problems. With reduced motion on, dialogs opened mostly off the screen. Daily log's Save button did not line up with the form on desktop.

New parts, so pages stop drawing their own:

| Part | Replaces |
| --- | --- |
| Page header: title, up to two icon buttons, tabs | About 10 title styles |
| Tabs, scrolling sideways on phones | Four tab styles: Fitness, Finances, Todos, Calendar |
| Block, full and short | Copies of the blue and green block markup |
| Card, from `today/SectionCard.tsx` | `border-border`, `bg-panel` and `bg-neutral-900/40` boxes |
| Row and check row, from `today/CheckRow.tsx` | Separate rows on Home, Todos and Projects |
| Field, 16px text and 44px high | Fields that zoom |
| Sheet: bottom on phones, centred on desktop | Separate `fixed inset-0` dialogs |
| Small line and bar charts | `MiniChart` and one-off bars |

- Build on `ui/heroStyles.ts`, `money/financeHeroStyles.ts` and the Radix `ui/sheet.tsx` already in the project. No new packages.
- Use them on Today and Daily log first, because those pages are closest to the pattern.
- Keep Daily log's Save button fixed above the tab bar on phones. The design shows it at the end of the form, but fixed is easier to reach.
- Update `DESIGN.md` and `docs/COMPASS_NAVIGATION_GUIDE.md` with the page order, tabs, no-data rule, charts and the new + position.

### Step 3. Todos and Routines

The worst pages for tapping, so they come first. Built.

Changed while building:

- The add box shows days and time of day only once a routine has a name, so the list starts higher on a phone.
- The history strip opens the three days you can still fix, at full size. Missed days are grey, not red, because `DESIGN.md` says not to nag.
- Times of day with no routines are hidden. They are still in "Edit times of day".
- Deleting a todo asks first. Adding or editing offline no longer gets stuck on "Adding…" or "Saving…".
- `ConfirmDialog`, which other pages share, has the new look.

- Files: `todos/page.tsx`, `TodosTab.tsx`, `RoutinesTab.tsx`, `TimeBlockManager.tsx`.
- Todos: the add box moves into the block, with date and repeat under it. Groups keep their names: Overdue, Today, Upcoming, No date, Done.
- Routines: each row keeps its check button, streak and best. The 28-day strip becomes display only, except the days you can still edit (today and the three before), which get full-size buttons. Move, pause, edit and delete go into one menu per row.
- `RoutinesTab` is also used inside Manage routines on Today, so check it there too.
- Tests: `todos`, `recurring-todos`, `today`.

### Step 4. Nori

- Files: `nori/page.tsx`, `NoriChat.tsx`, `ThreadList.tsx`.
- Add "Chats" and "New chat" to the phone title row. Chats opens `ThreadList` in a sheet.
- The message box sits above the tab bar and stays visible with the keyboard open.
- Keep the Confirm and Skip step for anything Nori writes (ADR 0004).
- There are no Nori browser tests. Add one for starting and switching chats, with the assistant's reply mocked.

Built, with these additions:

- Nori now answers after looking something up. Before, it read the data and stopped without a reply.
- An answer no longer shows twice for a moment when it finishes.
- A failed answer has a Try again button, and the cause goes to the browser console instead of the chat.
- The page follows the newest message, unless you scrolled up to read.
- On Today, End day waits while a reopened day is still saving. Before, the tap did nothing.
- `ConfirmDialog` now uses the same dialog library as the other sheets, so it works on top of one.
- `NoriPanel.tsx` was not used anywhere and is deleted (planned for step 13).

### Step 5. Home

- Files: `app/(app)/page.tsx` and the 14 components it uses from `components/dashboard/`.
- The block shows the streak and the last 14 days. `StreakCard` already loads 60 days.
- Every section stays: Today, bodyweight goal, this week, todos, projects, routines, finances, consistency, trends, activity, volume by muscle and PRs. Consistency, the bodyweight goal and the two Today links are missing from the design, so they go in the This week and Bodyweight cards.
- "Past days" opens Today, because `/history` only redirects there.
- On phones the four trends sit two by two.
- Tests: `recurring-todos` and `auth` use Home.

Built, with these additions:

- Home loads each kind of data once and its cards share it. Before, cards loaded the same todos, projects and daily logs separately. The calculations are in `lib/dashboard/home.ts`.
- In the morning the block shows the streak up to yesterday. Before, it showed 0 until today was logged.
- One rule decides whether a day counts as logged: `hasDailyLog`, which Today already uses. The streak and Activity each had their own shorter list, so a day with only wins, struggles, plans or carbs and fat now counts.
- A todo ticked on Home stays in place and can be undone.
- With no data, "Set up Compass" links to the first steps and "Appears as you log" says what each chart still needs. The checklist that tracks progress came in part 2.
- New parts: `LineChart` and `MeterRow`. New tests: `home.spec.ts`.

### Step 6. Nutrition

Built. The parts now live in `src/components/nutrition/`; `MealLogger` and `FoodLibraryModal` are gone, along with an unused copy of the meal logger inside the Daily log form. Issues #28, #29 and #31 are new features and stay open. #30 is partly covered: still missing are the circular chart and putting recent and saved foods first when logging.

- Files: `nutrition/page.tsx`, `nutrition/history/page.tsx`, `MealLogger.tsx`, `FoodLibraryModal.tsx`.
- The page is already close. This step covers title row buttons, button sizes, fields, the log and library sheets, and faint text.
- Issues #27 to #31 already plan Nutrition changes. Check them first so the work is not done twice.
- Tests: `nutrition-redesign`, `nutrition-targets`.

### Step 7. Fitness

Built. An unfinished workout takes over the block, and the next one moves to a card. The week strip, its arrows and the weekly targets are on Overview only. `/workout` and the Strength tab are one page. The exercise editor and picker are restyled too, so step 13's workout screen already has them.

- Files: `fitness/page.tsx`, `running`, `sports`, `weight-lifting`, `FitnessTabs.tsx`, the run and sport loggers, and `workout/page.tsx` with its `landing/` cards.
- The next workout becomes the block. "Fitness Hub" becomes "Fitness".
- Keep the resume banner first: an unfinished workout matters more than the next one. Also keep week arrows, health snapshot, activity links, weekly goals and recent activity.
- Tests: `fitness-activity-logging`.

### Step 8. Finances

Built. Calculations and saving are unchanged. Deleting a fee, account or investment now asks first, and failed saves show a message.

- Files: `money/page.tsx`, `money/transactions/page.tsx`, and the tabs and dialogs in `components/money/`.
- Do this only after step 0 has repaired the Finances and transfer tests.
- Split it in two: Spending and Transactions first, then Insights, Budget, Accounts, Investments and Net worth.
- Bank card artwork stays as it is, as `DESIGN.md` allows.
- Tests: `money`, `transfers`, `auth`.

### Step 9. Calendar

Built. What is saved has not changed. The page is now split into `components/calendar/` and `lib/calendar/items.ts`. Events at the same time sit side by side, and the timeline stretches to fit early and late ones. Agenda lists only days that have something.

- File: `calendar/page.tsx`.
- "My Calendar" becomes "Calendar". On phones, month days show dots and the chosen day is listed below.
- The short block shows what is next, using `nextEntry` from `lib/today/schedule.ts`. It covers today only; later days come in part 2.
- Keep every `data-testid`. `calendar.spec.ts` checks previews inside month days, so those checks move to the day list on phones.

### Step 10. Projects

Built. What is saved has not changed. The page is now split into `components/projects/` and `lib/projects/progress.ts`. The list also shows each project's next two todos, which can be ticked there. On phones, todos are dragged by a handle or moved from their menu.

- File: `projects/page.tsx`, both the list and the board.
- List: short block, search, type tabs, project cards. The four totals become one line of text.
- Board: no mockup exists. Phones keep one column at a time, with the pattern's tabs, cards and sheets.
- Tests: `recurring-todos` uses the board's column buttons by name.

### Step 11. Goals

Built. The page is now split into `components/goals/` and `lib/goals/`. A goal opens in a dialog with its numbers, milestones, status and state. Two fixes came with it: every active goal in an area is listed, where only the first was, and a target left blank is no longer saved as 0. Older goals saved with 0 show no target.

- File: `goals/page.tsx`.
- The block shows the most urgent goal, from `urgentGoals`, with its next step from `goalNextStep`. If no goal is urgent, it shows the first active goal.
- Progress is milestones done, or the tracked number for goals that have one. A goal with neither shows its status in words, not an empty bar.
- The five-step new goal form keeps its steps and moves into a sheet.
- Tests: `goals`, `auth`.

### Step 12. Settings

Built. What is saved has not changed. Coming back from Google opens Integrations and says how it went. The Density setting did nothing, so it was removed in step 13.

- Files: `settings/page.tsx` and `components/settings/`.
- One section at a time, with sideways tabs on phones. `#appearance` and the other six section links still open the right one.
- The four summary tiles go, because each value is already shown in its section.
- Tests: `settings`, `auth`.

### Step 13. Remaining screens and clean-up

Workout in progress: built. How sets are saved, synced and recovered has not changed. On purpose, four things work differently: the log button saves one set unless you pick more, the tab bar is hidden during a workout, finishing early asks first, and a finished workout shows a summary that cannot be edited.

Program editor: built. What is stored has not changed. Each dialog saves its own change, so there is no separate Save on the page, and deleting a workout asks first. It shares the exercise editor and picker with the rest of Fitness, so its own picker is gone.

Exercise detail: built. The history still covers 26 weeks and the estimate is worked out the same way. Bodyweight sets now show, instead of the page saying there are none. History opened from a workout goes back to that workout.

Activity detail: built. It opens on the result, with editing in a dialog. Only the fields that were changed are checked and saved, so a watch's exact time and pace survive other edits. A run logged with only a distance can now be edited.

Past day (`history/[date]`): built. Nothing led to it, so the calendar button on Daily log now opens days older than a week there. It also shows what it used to leave out: carbs, fat, priorities, wins, struggles, the plan for the next day, and that day's activity. It is still read-only.

Setup and sign-in: built. Two things work differently on purpose. Finishing setup no longer starts a day, because that only happens on Today, so new accounts land there. An account that already exists can leave the nutrition part for later.

- Workout in progress (`workout/[id]`), program editor, exercise detail, activity detail, `history/[date]`, setup wizard and sign-in. These have no mockups, so design the workout screen on the canvas before building it. It is used mid-set, one-handed and offline (ADR 0009), so it needs its own care.
- Remove the floating + button on desktop, and old styles that nothing uses.

Clean-up: done. On desktop, quick capture is at the top of the sidebar instead of floating. It was planned for the title row, but some pages already have two controls there. The dialog itself still had the old design, so it was rebuilt too. Water is now added to the day's total, where it used to replace it, and saving works offline. Unused components, functions, styles and nine packages are gone.

## Part 2: new features shown in the designs

These are not restyling. Each can be added alone, after its page's step.

| Feature | Page | Data |
| --- | --- | --- |
| Setup checklist and starter buttons | Home, Today, Todos | **Built.** Six steps, each done when what it asks for exists. Home shows them until they are done, hidden, or there are seven daily logs or workouts. Hiding is saved on the profile, so it holds on every device. The first priority can be typed on Home, but the day still starts on Today. Starters add with one tap and stay while the page is open, so several can be added in a row. |
| Program cards | Fitness | **Built.** All four, on Overview and the Program page until there is a program. Tapping a number of days goes to that program. The server is asked first, so a program that failed to load is never replaced. |
| Quick foods on the page, copy yesterday | Nutrition | **Built.** "Log again" sits right under the calories on phones, not at the end as drawn, so a usual food is one tap away. |
| Calories this week, with target line | Nutrition | **Built.** Shows from three finished days with food. Today and days without food are left out of the average. Tapping a bar opens that day. |
| Bodyweight, sleep and mood beside the form | Daily log | **Built.** Bodyweight covers two weeks, because few people weigh in daily. The sleep bars are not links: leaving would lose what is typed. |
| Due soon, finished this month, todos finished | Projects | **Built.** "Finished this month" became the last 30 days, so it does not empty on the 1st. The chart covers the last seven days and shows from three finished todos. All three follow the tab and the search. |
| Next event on a later day, quick add, planned workouts | Calendar | **Built.** Quick add shows only while the calendar is empty. Planned workouts show from today on, because on past days a plan would read as a missed workout. Days with only a workout get a grey dot, so events still stand out. |
| Milestones ahead | Goals | **Built.** Milestones can have a date, and can now be added, changed and removed after the goal is created. |
| Add next step to Today | Goals | **Built.** Only while a day is in progress, because a day starts on Today alone. |
| Category amounts in the budget block | Finances | **Built.** The three limits closest to running out, on Spending only. Budget lists them all. |
| Project boards to start from | Projects | **Built.** Website, Video and Blog post, each with its first todos. They are on the empty page and in the New project form. |
| Suggested goals | Goals | **Built.** Three per area, on the empty page and in the New goal form. Ideas with a number fill it in. |
| Finish dates for goals and milestones | Goals | **Not stored today.** Needs a new field and a rules check. Left out of the designs. |

## Order and size

| Step | Size | Risk |
| --- | --- | --- |
| 0 Tests | Medium | Low |
| 1 Quick capture | Small | Low |
| 2 Shared parts, Today, Daily log | Large | Medium: later steps depend on it |
| 3 Todos and Routines | Medium | Medium |
| 4 Nori | Small | Medium: keyboard on iPhone |
| 5 Home | Medium | Low |
| 6 Nutrition | Small | Low |
| 7 Fitness | Large | Medium |
| 8 Finances | Large, two parts | High: money |
| 9 Calendar | Large | Medium |
| 10 Projects | Large | Medium: board and dragging |
| 11 Goals | Medium | Low |
| 12 Settings | Medium | Low |
| 13 Remaining screens | Large | High: workouts offline |

Steps 0 to 2 go in order. Steps 3 to 12 can then be reordered, except that 8 needs 0. Step 13 is last.

## Not covered

- The iPhone keyboard, home bar and installed app need checking on your phone. Browser tests cannot show them.
- Measurements used sample data. Your real lists are longer, so step 2 includes a check with long lists.
