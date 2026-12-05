# Compass Revamp — Published GitHub Issues

> Status: the 26 approved tickets have been published in `XJLabide/Compass`. This file preserves the ticket scope and acceptance criteria expanded from `COMPASS_REVAMP_GUIDE.md` and `COMPASS_NAVIGATION_GUIDE.md`. `T01`–`T26` are stable local identifiers; the GitHub issue mapping is below. Technology choices marked deferred in the revamp guide remain out of scope here.

> The stack and external providers remain intentionally undecided; issues specify user-visible behavior rather than choosing a framework, database, hosting provider, exchange-rate vendor, or LLM vendor.

## First usable release

The first usable release is the daily follow-through loop: T01–T08. Later tickets add the supporting workspaces and integrations without changing that core loop.

## Published issue map

Issues are labeled `ready-for-agent`. The priority-linking ticket was published last during review, so its GitHub number is #26 even though its local ID is T09.

| Local ID | GitHub issue | Title |
| --- | --- | --- |
| T01 | [#1](https://github.com/XJLabide/Compass/issues/1) | Create the private account and profile foundation |
| T02 | [#2](https://github.com/XJLabide/Compass/issues/2) | Build the responsive app shell and navigation |
| T03 | [#3](https://github.com/XJLabide/Compass/issues/3) | Add offline capture and conflict-safe sync |
| T04 | [#4](https://github.com/XJLabide/Compass/issues/4) | Plan up to three daily priorities |
| T05 | [#5](https://github.com/XJLabide/Compass/issues/5) | Manage shared tasks and recurring task instances |
| T06 | [#6](https://github.com/XJLabide/Compass/issues/6) | Track scheduled routines |
| T07 | [#7](https://github.com/XJLabide/Compass/issues/7) | Close the active day with an outcome review |
| T08 | [#8](https://github.com/XJLabide/Compass/issues/8) | Add optional daily check-ins |
| T09 | [#26](https://github.com/XJLabide/Compass/issues/26) | Link priorities to records and suggest useful candidates |
| T10 | [#9](https://github.com/XJLabide/Compass/issues/9) | Build the in-app calendar |
| T11 | [#10](https://github.com/XJLabide/Compass/issues/10) | Import selected Google Calendars read-only |
| T12 | [#11](https://github.com/XJLabide/Compass/issues/11) | Build general-purpose project boards |
| T13 | [#12](https://github.com/XJLabide/Compass/issues/12) | Build goals with manual and qualitative progress |
| T14 | [#13](https://github.com/XJLabide/Compass/issues/13) | Link projects and goals |
| T15 | [#14](https://github.com/XJLabide/Compass/issues/14) | Calculate goal measures from tracked data |
| T16 | [#15](https://github.com/XJLabide/Compass/issues/15) | Create and schedule strength programs |
| T17 | [#16](https://github.com/XJLabide/Compass/issues/16) | Log strength workouts and progress |
| T18 | [#17](https://github.com/XJLabide/Compass/issues/17) | Log running and sports manually |
| T19 | [#18](https://github.com/XJLabide/Compass/issues/18) | Log nutrition and reusable saved meals |
| T20 | [#19](https://github.com/XJLabide/Compass/issues/19) | Track cash flow, budgets, accounts, and recurring charges |
| T21 | [#20](https://github.com/XJLabide/Compass/issues/20) | Value investments and show net-worth history |
| T22 | [#21](https://github.com/XJLabide/Compass/issues/21) | Build the Home weekly overview |
| T23 | [#22](https://github.com/XJLabide/Compass/issues/22) | Add global quick capture |
| T24 | [#23](https://github.com/XJLabide/Compass/issues/23) | Add opt-in reminders |
| T25 | [#24](https://github.com/XJLabide/Compass/issues/24) | Add the permissioned Nori assistant |
| T26 | [#25](https://github.com/XJLabide/Compass/issues/25) | Export and permanently delete personal data |

## Tickets

### T01 — Create the private account and profile foundation

**Blocked by:** None.

**What to build:** Give the owner a private account, cross-device data ownership, and a short first-run profile setup. Start with fresh Compass data; do not import old records.

**Acceptance criteria**

- Sign-in supports Google and email/password for one private owner.
- User data belongs to that owner and is available across their devices.
- Setup asks for timezone, display units, and reporting currency.
- Nutrition targets and wake/bed times are optional and editable later.
- A new account starts empty; there is no legacy-data migration.

### T02 — Build the responsive app shell and navigation

**Blocked by:** T01.

**What to build:** Implement the approved mobile/desktop navigation, Safari-first installable PWA experience, themes, and app-wide accessibility baseline.

**Acceptance criteria**

- After sign-in, open the originally requested protected destination; otherwise open Today on Execution.
- Mobile bottom tabs are Today, Home, Nutrition, and Fitness, each with icon and text label.
- Mobile More is a grouped sheet: Planning (Calendar, Projects, Goals), Tracking (Todos, Finances), Tools (Nori, Settings).
- More closes on selection, close button, outside tap, or Escape; keyboard focus returns to its opener.
- Desktop lists all destinations directly: Today/Home first; Planning (Calendar, Projects, Goals); Tracking (Nutrition, Fitness, Todos, Finances); and Tools (Nori). Settings is separate, pinned at the bottom above the collapse control.
- Desktop sidebar starts expanded, can collapse, remembers the preference on that device, and labels collapsed icons on hover/focus with screen-reader names.
- Tablet layout adapts to available width; iPhone Safari and desktop are first-class, while other modern browsers remain usable.
- Global navigation stays reachable without covering focused work and opens section hubs; nested pages keep the parent active with a page title and direct parent link.
- Contextual Back returns to the page that launched the workflow and preserves its context.
- Today preserves its selected date/tab while navigating between sections, then resets to the active day and Execution when the app is reopened.
- A Safari Home Screen shortcut launches the responsive PWA in an app-like standalone view; no native widget is required.
- Light/dark themes are supported, with device appearance as the default.
- Use a calm, high-contrast visual language, restrained color, clear hierarchy, and responsive information density.
- Keyboard use, screen-reader semantics, focus visibility, contrast, and touch targets work app-wide.

### T03 — Add offline capture and conflict-safe sync

**Blocked by:** T01, T02.

**What to build:** Let the owner use recently loaded data and queue ordinary changes while offline, then synchronize them safely.

**Acceptance criteria**

- Previously loaded data remains viewable offline.
- New records and ordinary updates/check-offs queue locally and show pending-sync state.
- New records from devices merge without duplicate creation on retry.
- If two devices change the same existing record before sync, surface a conflict instead of silently overwriting either edit.
- Deletions wait until the device is online.

### T04 — Plan up to three daily priorities

**Blocked by:** T01–T03.

**What to build:** Let the owner define the few outcomes that matter most for any day.

**Acceptance criteria**

- A day can have zero to three ranked priorities.
- Priorities can be drafted or edited at any time for today or a future date.
- A priority can be written in the user's own words; priorities are ranked, not time-blocked.
- Scheduled commitments appear separately and do not automatically become priorities.
- Carry-forward candidates are suggested, never added automatically.

### T05 — Manage shared tasks and recurring task instances

**Blocked by:** T01–T03.

**What to build:** Provide one task record across task, Today, Calendar, and project views, including discrete repeating actions.

**Acceptance criteria**

- Tasks can stand alone or belong to at most one project.
- Tasks have a finite completion point and support due date, priority, and note; a due date does not create a time block.
- Discrete recurring tasks create a new finishable occurrence each time they repeat.
- Completing a task in one view updates the same task in other views.
- A task can support a daily priority without controlling the priority's overall outcome.

### T06 — Track scheduled routines

**Blocked by:** T01–T03.

**What to build:** Track repeated behaviors separately from finishable tasks.

**Acceptance criteria**

- Routines support selected days or a frequency target, with an optional time-of-day label but no required clock time.
- Users can pause or resume routines and check them off for a day.
- Only scheduled days affect completion/streak calculations; unscheduled days do not count as missed.
- Streaks follow the routine's schedule rather than requiring an unbroken calendar-day chain.
- Routines stay in the Today checklist rather than becoming calendar events.

### T07 — Close the active day with an outcome review

**Blocked by:** T04–T06.

**What to build:** Let the owner review priorities and end daily logging without losing access to the app.

**Acceptance criteria**

- End Day presents each priority with Done, Partly done, Not done, and No longer relevant outcomes; the user chooses.
- Linked task/activity state can provide evidence or a suggestion, but never silently decides the priority outcome.
- An optional reflection note or prompt can be completed; no reflection is required to end the day.
- Unfinished priorities are offered as next-day candidates; the user explicitly chooses what carries forward.
- Ending the day pauses new daily logs until Start My Day, but does not restrict navigation or access to saved/backfilled data.
- The user may end the day with open items after seeing a concise reminder.

### T08 — Add optional daily check-ins

**Blocked by:** T01–T03.

**What to build:** Make personal health/reflection measures available without turning them into a mandatory daily form.

**Acceptance criteria**

- Optional fields include bodyweight, sleep, mood, water, steps, and a note.
- The user can inspect or backfill earlier dates.
- Units and dates follow the profile preferences.
- The Daily Log remains independent from Nutrition meal logging and does not block End Day.

### T09 — Link priorities to records and suggest useful candidates

**Blocked by:** T04–T08, T10, T16–T21.

**What to build:** Connect daily outcomes to evidence from tasks, commitments, routines, and tracked activities without automatic completion.

**Acceptance criteria**

- A priority can be freeform or link to multiple supporting tasks/activities.
- Links do not duplicate source records or couple a priority's completion to a task's completion.
- Candidate suggestions may use carried priorities, due tasks, calendar commitments, routines, and available domain activity.
- Suggestions are user-selected; the app never picks priorities automatically.

### T10 — Build the in-app calendar

**Blocked by:** T01–T03, T05.

**What to build:** Show fixed commitments and due-date tasks in one date-based view.

**Acceptance criteria**

- Users can create one-time events and weekly recurring classes/events with optional date bounds, time, and location.
- Due tasks appear in the selected-day agenda as deadlines, not time blocks.
- Routines remain in Today, not the calendar.
- Day agendas distinguish timed commitments from untimed due tasks and allow task completion.
- Calendar editing/deletion preserves the shared task record and uses in-app confirmation for destructive actions.

### T11 — Import selected Google Calendars read-only

**Blocked by:** T10.

**What to build:** Bring selected Google Calendar events into Compass as read-only context.

**Acceptance criteria**

- The owner chooses which calendars to import.
- Imported items are visibly distinguishable and retain their external identity for refresh/update.
- Compass does not edit or sync changes back to Google Calendar.
- Connection status and last-sync/error state are visible.

### T12 — Build general-purpose project boards

**Blocked by:** T01–T03, T05.

**What to build:** Organize finite work in general-purpose Kanban projects using the shared task records.

**Acceptance criteria**

- Projects are not limited to Dev or Content categories.
- Each project can define its own ordered Kanban stages.
- Project cards are shared tasks, not duplicates; a task belongs to at most one project.
- Completed and Archived are distinct: completion records an outcome; archiving hides a project without claiming success.
- Project-goal linking remains optional and is completed with T13.

### T13 — Build goals with manual and qualitative progress

**Blocked by:** T01–T03.

**What to build:** Track longer-horizon outcomes, with editable life areas and optional project relationships.

**Acceptance criteria**

- Goals can be qualitative or measurable and belong to an editable life area.
- Lifecycle states are Active, Later, and Completed, separate from progress.
- Goals support optional milestones and manual measures.
- Progress displays values, targets, trends, and sources when available; it avoids opaque on-track labels.

### T14 — Link projects and goals

**Blocked by:** T12, T13.

**What to build:** Allow a project to support multiple goals and a goal to be supported by multiple projects, without requiring either relationship.

**Acceptance criteria**

- Project-goal links are optional and many-to-many.
- Removing a link does not delete either the project or goal.
- Project completion does not automatically complete a goal.

### T15 — Calculate goal measures from tracked data

**Blocked by:** T06, T08, T13, T17–T21.

**What to build:** Populate supported goal measures from the user's tracked data while preserving manual options.

**Acceptance criteria**

- Supported sources include bodyweight, workouts/week, calorie/protein averages, steps, sleep, routine completion, and budget spend where that data exists.
- Each displayed value identifies its source and measurement window.
- Missing data is shown as unavailable, not zero.
- Computed values never silently change the goal's lifecycle state.

### T16 — Create and schedule strength programs

**Blocked by:** T01–T03.

**What to build:** Let the owner save multiple strength programs and plan sessions by week or date.

**Acceptance criteria**

- A program contains named ordered sessions and planned exercises.
- A default weekly schedule is available.
- A user can choose a session from any saved program for one date without changing other dates.
- Date-specific choices override that date only; ad hoc sessions remain possible.

### T17 — Log strength workouts and progress

**Blocked by:** T16.

**What to build:** Record strength sessions and provide useful history/progress feedback.

**Acceptance criteria**

- Sets record exercise, weight, reps, and optional RPE.
- The logger can prefill comparable prior values.
- Completed workouts appear in history; personal records and estimated strength trends are calculated automatically.
- In-progress workouts can be resumed; abandoned sessions do not pollute completed history.

### T18 — Log running and sports manually

**Blocked by:** T01–T03.

**What to build:** Capture runs and sports sessions without live GPS tracking.

**Acceptance criteria**

- Run entries support date, distance, duration, pace/type, and optional notes/intensity.
- Sports logging is quick for casual activity and supports optional match score, opponent, and result.
- Activities appear in Fitness history and can support a daily priority.

### T19 — Log nutrition and reusable saved meals

**Blocked by:** T01–T03.

**What to build:** Track calories/macros with manual meal logging and saved meal templates.

**Acceptance criteria**

- User-editable targets cover calories, protein, carbohydrates, and fat.
- Meals can be logged manually with optional breakfast/lunch/dinner/snack category.
- A saved meal can be a one-tap total-macro preset or an ingredient-based template with reusable ingredient nutrition and scalable portions.
- Meal history snapshots the values at log time; later template edits do not rewrite history.
- No external food database is required.

### T20 — Track cash flow, budgets, accounts, and recurring charges

**Blocked by:** T01–T03.

**What to build:** Support manual personal-finance records without bank connections.

**Acceptance criteria**

- Users can manually record income/expenses with date, category, and note; custom categories are supported. No bank connection is required.
- Category-level monthly budgets are optional.
- Accounts include assets and debts for net-worth calculation.
- Recurring charges/subscriptions have cadence and next expected date, separate from posted transactions.
- Financial records retain their own currency.

### T21 — Value investments and show net-worth history

**Blocked by:** T20.

**What to build:** Track investments and consolidate financial value in a chosen reporting currency.

**Acceptance criteria**

- Holdings support stocks, ETFs, and crypto, with manual values as fallback.
- Quotes refresh when Portfolio opens and on demand; show an “as of” time.
- Foreign amounts convert using rates with freshness shown; original amounts/currencies remain intact.
- Net worth includes assets, investments, and debts and has historical snapshots.
- No bank/brokerage account connection or trades are initiated.

### T22 — Build the Home weekly overview

**Blocked by:** T04, T07–T08, T10, T12–T15, T17–T21.

**What to build:** Provide a curated weekly cross-domain overview without duplicating Today.

**Acceptance criteria**

- The default view emphasizes the current week and offers longer-term trends for deeper review.
- Summaries link into the relevant workspace.
- The user can hide/reorder a limited set of modules; there is no full widget builder.
- Daily priorities remain on Today, not duplicated as a second planning surface.

### T23 — Add global quick capture

**Blocked by:** T04–T05, T08, T19–T20.

**What to build:** Capture common records from any page without opening a full workspace first.

**Acceptance criteria**

- Quick capture can add a task, daily priority, meal, income/expense, or quick note.
- The control is available across responsive layouts and does not obstruct the active task.
- Detailed workout and check-in flows remain in their dedicated workspaces.

### T24 — Add opt-in reminders

**Blocked by:** T02, T05, T07, T10.

**What to build:** Offer restrained, user-controlled daily-close and dated-task reminders.

**Acceptance criteria**

- Reminders are opt-in and use user-selected local times where relevant.
- The app supports one daily close reminder and optional dated-task reminders.
- Reminders do not repeat or nag after the user has acted.
- Permission and reminder status are visible and can be changed in Settings.

### T25 — Add the permissioned Nori assistant

**Blocked by:** T05–T21.

**What to build:** Provide persistent, user-initiated cross-domain assistance with tightly scoped data access.

**Acceptance criteria**

- Nori responds only when the user asks and reads only context relevant to the request.
- It can read relevant information across shipped modules, including projects/goals, calendar, fitness, nutrition, and finances.
- It can summarize/query supported records and propose writes only to everyday records such as tasks, routines, check-ins, meals, and expenses.
- Every write shows the proposed change and requires confirmation; destructive actions and portfolio changes are unavailable.
- Ambiguous requests trigger a clarifying question rather than a guessed write.
- Threads persist, can be revisited/deleted, and the UI discloses external model processing with a way to disable Nori.

### T26 — Export and permanently delete personal data

**Blocked by:** T01, T05–T21, T25.

**What to build:** Let the owner keep a copy of their records or permanently remove the account's data.

**Acceptance criteria**

- Export includes all user-owned product records in a documented, usable format.
- Permanent deletion requires deliberate confirmation and covers all user-owned data, including nested assistant history and imported records.
- The UI clearly reports success or failure; no partial deletion is presented as complete.
