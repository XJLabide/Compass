# Compass — Whole-App Revamp Interview Guide

> Working product guide created through the grill-with-docs interview. It records settled decisions and open questions for the from-scratch revamp. The existing [`COMPASS_REBUILD_SPEC.md`](COMPASS_REBUILD_SPEC.md) is an inventory of the current app, not an automatic commitment to retain every feature. Updated 2026-10-08.

## Revamp goal

Reconsider the whole Compass app before rebuilding it. Keep the existing functionality inventory available as source material, but let the user's answers determine the new product promise, audience, feature scope, and domain language.

## Product direction for review

Compass is a private personal app whose central job is to help its owner follow through on what matters each day. It is a Safari-first responsive web app that can be added to the Home Screen and launched as a standalone PWA. It syncs one person's data across devices and starts with fresh data, without migrating existing Compass records.

The main loop is **plan → act → review**. The user can draft up to three priorities for any date, use linked tasks or activities as supporting evidence, and choose an outcome at End Day. Tasks, routines, and calendar commitments remain distinct concepts; the app suggests carry-forward but never does it automatically. End Day pauses new daily logs without blocking the rest of the app.

The first usable release should deliver Today, priorities, tasks/routines, and the end-of-day review. The full redesign keeps projects/goals, calendar, fitness, nutrition, finance, Nori, and Home in discovery scope; each remains modular and supports daily follow-through without making Today a duplicate of every workspace.

The interface adapts to mobile and desktop, supports app-wide accessibility, uses a calm high-contrast visual language with light/dark themes, and keeps personal data under the owner's control. Nori is on-demand and permissioned; financial data is manually entered; offline actions queue and same-record conflicts are surfaced.

### Decisions intentionally deferred to technical design

- Framework, database, hosting, authentication provider configuration, and migration implementation.
- Exchange-rate provider and update cadence; portfolio price provider details.
- Nori model/provider and exact data-retention policy at that provider.
- Exact offline conflict-resolution UI and merge mechanics.
- Detailed acceptance criteria, metric windows, and calculations for auto-tracked goals.

## Settled direction so far

The navigation interview is recorded in [`COMPASS_NAVIGATION_GUIDE.md`](COMPASS_NAVIGATION_GUIDE.md). Its accepted decisions remain the current navigation baseline:

- Daily use is highest priority; the default authenticated destination is Today/Execution unless sign-in must return to a requested protected page.
- Mobile uses labeled Today, Home, Nutrition, Fitness tabs and a grouped More bottom sheet; desktop lists all sections in a grouped, collapsible sidebar, with Settings pinned at the bottom.
- Navigation adapts to screen width and supports keyboard and screen-reader use.
- End Day pauses daily logging but leaves the rest of the app usable; saved data and backfill remain accessible.
- Contextual Back returns to the page that launched the workflow; global navigation opens a section hub.

Treat these as current decisions from the interview; revisit them only if later product choices create a conflict.

### Product foundation

- **Audience:** The app is for the user personally.
- **Core outcome:** Daily follow-through—helping the user reliably act on what they decide matters.
- **Supporting domains:** Planning, health (fitness and nutrition), money, and reflection support daily follow-through. Tasks, routines, projects, goals, calendar, and Nori remain part of the full redesign scope.
- **Daily cycle:** A deliberate loop of deciding what matters today, acting on it, and closing with a brief review.
- **Daily plan:** At the start of the day, the user selects up to three priorities; scheduled commitments appear separately.
- Priorities may be drafted or edited at any time.
- **End-of-day review:** The user reviews outcomes, may add an optional reflection, and chooses any priorities to carry forward.
- Review outcomes are Done, Partly done, Not done, or No longer relevant; the user chooses the outcome.
- Unfinished priorities are suggested for the next day, but nothing carries forward without the user's choice.
- A daily priority can be freeform or linked to multiple tasks/activities. Links can provide progress evidence or an outcome suggestion, but do not automatically set the priority's outcome.
- Daily plans can be drafted for future dates without changing the currently active day.
- End Day offers an optional reflection note; writing one is never required to close the day.
- Keep the current feature areas in discovery scope; decide their role and feature details during the revamp rather than assuming every current screen is mandatory.
- Keep tasks and routines distinct: tasks are finite actions; routines are repeated behaviors tracked over time.
- Keep Today and Home distinct: Today supports daily planning/action; Home gives the broader progress overview.
- Keep projects and goals distinct: projects have a deliverable/finish point; goals describe a desired outcome or direction.
- Goals may be qualitative or measurable, grouped by editable life areas; projects are general-purpose and may optionally support a goal.
- Project cards are shared tasks, not duplicated records; project boards use Kanban.
- Goal progress can use tracked app data or manual updates, with the source made visible.
- A task belongs to at most one project; it may also stand alone.
- Projects and goals have optional many-to-many links.
- Each project can define its own Kanban stages.
- Recurring tasks represent discrete actions with a finish point per occurrence; routines represent repeated behaviors tracked across time.
- Goals can be Active, Later, or Completed; lifecycle is separate from progress.
- A project can be Completed while remaining available to revisit; Archived is for removing it from active views without claiming it was completed.
- Measurable goal progress should show value, target, trend, and source; avoid unsupported “on track” judgments.
- Routines use day/frequency schedules with optional time-of-day labels; exact clock times are not required.
- Calendar combines timed commitments and due-date tasks; a due task is not automatically a time block.
- Routines remain in the daily checklist rather than being turned into calendar events.
- External Google calendars are read-only imports of calendars the user chooses.
- Fitness spans strength training, running, and sports; Nutrition remains a detailed workspace with a daily summary.
- Strength training supports both structured and ad hoc sessions; multiple programs can schedule sessions on specific dates; running is manually logged; sports logs are quick with optional match details.
- Multiple saved training programs can be used; a workout session from any program can be assigned to one date without changing the rest of the plan.
- Programs have a default weekly schedule with date-specific overrides; strength sets record weight/reps and optional effort rating; PRs and estimated strength trends are automatic.
- Nutrition supports calorie and macro targets; manual meal entries can be saved and reused, including combined meals such as chicken breast with rice; meal categories are optional.
- Saved meals can be one-tap macro-total presets or include optional ingredient portions for scaling.
- Logged meals preserve the nutrition values recorded at the time of logging; later template edits do not rewrite history.
- Ingredient-based meals calculate and scale nutrition totals from user-entered ingredient data; macro-total-only presets remain available.
- Daily check-in measures are optional, and end-of-day reflection supports freeform notes plus optional prompts.
- Finances remains a broad, modular workspace, with only relevant daily information surfaced in Today.
- Finance accounts and transactions are manually entered for now; category budgets are optional; recurring charges are tracked separately from posted transactions.
- Finance tracks assets and debts for net worth; portfolio supports stock/ETF/crypto quotes with manual fallback; records retain their currency with a chosen reporting currency.
- Convert foreign amounts using an exchange-rate service with freshness shown; refresh investment quotes on portfolio open or user request and show an “as of” time; preserve manual values as fallback. Provider choice remains a technical decision.
- Save net-worth snapshots to show changes over time.
- Nori remains an optional user-initiated assistant; it does not monitor or act in the background, and all data changes require confirmation.
- Nori reads only relevant data on request, can propose writes only to everyday records (tasks, routines, check-ins, meals, expenses), and cannot perform destructive actions or portfolio changes.
- Nori threads persist for later review and can be deleted by the user.
- Nori sends only request-relevant app context to its model service, discloses external processing, can be disabled, and clarifies ambiguous requests before proposing writes.
- Home is a cross-domain overview that does not duplicate Today; it starts curated and may offer limited hide/reorder controls.
- Provide quick capture from anywhere in the app without obscuring the current task.
- Home defaults to a current-week overview; quick capture supports tasks, daily priorities, meals, income/expenses, and quick notes.
- Onboarding is short and skippable for optional setup; reminders are opt-in/user-scheduled; users can export or permanently delete their data.
- Personal data syncs through the user's private account across devices.
- Offline mode shows previously loaded data and queues new entries for later sync with a visible pending indicator.
- Offline mode queues ordinary updates/check-offs; deletions wait until the device is online.
- Sync merges new entries automatically; if the same existing record changes on two devices, surface a conflict rather than silently overwrite either edit.
- Sign-in supports Google and email/password; appearance supports light/dark choice with device preference available.
- The primary usage model is an installable responsive web app opened in Safari; a Home Screen shortcut launches an app-like standalone view. A native widget is not part of the current direction.
- Accessibility is an app-wide baseline; use a calm, high-contrast visual language with restrained color and responsive information density.
- Keep the technical stack undecided until the product requirements are complete; prioritize iPhone Safari and desktop browsers while remaining usable in other modern browsers.
- Reminders are opt-in: one daily close reminder and optional dated-task reminders, without repeated nudges.
- Setup asks for timezone, units, and reporting currency; targets and wake/bed times are optional and editable later.

## Whole-app interview

### Open questions

No product questions remain open in this interview. The provider and implementation decisions listed above are intentionally deferred to technical design.

### Decision log

| # | Question | User answer | Settled understanding |
|---|---|---|---|
| 31 | Is the product for your own private use, or for multiple people/accounts? | “for me” | Build this as a personal app for the user. |
| 32 | What should the app help you achieve most reliably? | “a daily follow through (go with recommendation)” | Daily follow-through is the core outcome, with fitness, nutrition, planning, and money supporting it. |
| 33 | Should the day follow a plan → act → review loop? | “yes” | Yes. |
| 34 | Should the daily plan center on a few user-chosen priorities, with scheduled commitments separate? | “gi with recommendation” | Yes; the user chooses up to three priorities, while scheduled commitments remain separately visible. |
| 35 | Should End Day review priorities, invite brief reflection, and offer carry-forward? | “yes but how would the system do this?” | Yes; show priorities, let the user choose outcomes, offer optional reflection, and ask which unfinished priorities to carry forward. |
| 36 | Can a daily priority be either a linked app item or a freeform intention? | “go with reco” | Yes; support both. Show evidence for linked items, allow manual outcomes for freeform intentions, and have the user confirm either result. |
| 37 | When should the user choose and revise the day's priorities? | “Draft anytime” | Priorities can be drafted and edited at any time. |
| 38 | What outcome choices should End Day offer for each priority? | “Go with reco” | Done, Partly done, Not done, No longer relevant; the user chooses. |
| 39 | What should happen to priorities marked Not done? | “Go with reco” | Suggest them as candidates for tomorrow; require the user to choose before carrying any forward. |
| 40 | If a priority links to a task/activity, should completion automatically mark the priority done? | “go with reco” | No. Linked items provide evidence and may suggest an outcome; the user confirms the priority's overall result. |
| 41 | Can one priority be supported by multiple tasks or activities? | “yes” | Yes. |
| 42 | How should the user add priorities to the daily plan? | “go with reco” | Write a freeform priority or promote an existing task/activity. |
| 43 | Should the app suggest priority candidates from existing information? | “recommendation” | Yes; suggest, never choose automatically. |
| 44 | Should priorities be time-blocked or ranked? | “recomendation” | Rank by importance; keep time scheduling with separate calendar commitments. |
| 45 | Can priorities be drafted for future dates too? | “yes” | Yes; drafting a future plan does not change the active day. |
| 46 | Should End Day include an optional reflection note? | “recommendation” | Yes; optional and never blocks ending the day. |
| 47 | Keep all existing feature areas in discovery scope with Today as daily hub? | “yes” | Yes; evaluate each module's role and exact feature set instead of assuming every existing screen must remain. |
| 48 | Keep tasks and routines separate? | “yes” | Yes; tasks are finite actions, routines are repeated behavior tracked over time. |
| 49 | Separate daily Today from broader Home overview? | “yes” | Yes. |
| 50 | Keep projects and goals separate? | “yes” | Yes; projects have a deliverable/finish point, goals describe desired outcomes or direction. |
| 51 | Must every goal be measurable? | “both” | Goals may be qualitative, or include measures/milestones when useful. |
| 52 | Link projects optionally to goals, while allowing standalone projects? | “yes” | Yes. |
| 53 | Make projects general-purpose instead of only Dev/Content? | “general purpose” | Yes. |
| 54 | Should project cards be the same tasks wherever they appear? | “yes” | Yes; a task is shared across project, task list, Today, and Calendar views. |
| 55 | Should projects use Kanban or a simple task list? | “kanban board” | Kanban board. |
| 56 | Should goals support progress calculated from app activity and manual updates? | “Yes” | Yes; use tracked data where it fits, show the source, and allow manual updates. |
| 57 | Can a task belong to more than one project at once? | “Go with recommended” | One project maximum; standalone tasks are allowed. |
| 58 | Should project-goal links be optional and work in both directions? | “recommended” | Yes; many-to-many optional links. |
| 59 | Should each project define its own Kanban stages? | “yes” | Yes. |
| 60 | Keep recurring tasks distinct from routines? | “yes” | Yes; recurring tasks are finishable instances, routines track ongoing repeated behavior. |
| 61 | Use Active, Later, Completed goal states separate from progress? | “yes” | Yes. |
| 62 | Keep Completed and Archived projects separate? | “yes” | Yes; completion is an outcome, archive hides from active views. |
| 63 | Show goal evidence instead of vague status labels? | “yes” | Yes; show values, targets, trends, and sources. |
| 64 | Schedule routines by days/frequency, optionally time-labeled, without exact times? | “reco” | Yes; unscheduled days do not count as missed. |
| 65 | Combine timed commitments and due tasks in Calendar without treating tasks as time blocks? | “Reco” | Yes. |
| 66 | Keep routines in Today rather than Calendar events? | “reco” | Yes. |
| 67 | Import Google Calendar read-only rather than bidirectional editing/sync? | “reco” | Yes; import selected calendars as context. |
| 68 | Keep strength, running, and sports together under Fitness? | “yes” | Yes. |
| 69 | Keep dedicated meal logging/macros with a Today summary? | “yes” | Yes. |
| 70 | Support structured strength programs and ad hoc sessions? | “yes, i could also select what program am i going to take for a specific day” | Yes to both; multiple saved programs can supply a session for one date without changing the rest of the default plan. |
| 71 | Manual running logs or live GPS tracking? | “manual logging” | Manual entry of run details; no live GPS tracking. |
| 72 | Keep sports logging quick with optional match details? | “yes” | Yes. |
| 73 | Choose a session from any saved program for a date? | “yes” | Yes; assign one program's session to a date without changing the default plan. |
| 74 | Default weekly plan with specific-date override? | “yes” | Yes. |
| 75 | Record set weight/reps, optional RPE, and prefill last workout? | “yes” | Yes. |
| 76 | Automatically track PRs and estimated strength trends? | “yes” | Yes. |
| 77 | Support daily calorie/protein/carb/fat targets? | “yes” | Yes. |
| 78 | Manual meal logging with saved favorites instead of depending on external database? | “yes but only if its saved for instance (i saved a chicken breast meal + rice)” | Yes to manual and reusable combined meal presets; Q80/Q82 specify total-macro presets plus optional ingredient portions and scaling. |
| 79 | Make meal categories optional? | “recommended” | Yes; optional categories such as breakfast/lunch/dinner/snack. |
| 80 | Saved meal as total-macro shortcut, ingredient template, or both? | “recommended” | Both: one-tap combined totals and optional ingredient portions for scaling; no external database dependency. |
| 81 | If a saved meal changes, should already logged meals remain unchanged? | “yes” | Yes; logged nutrition is a snapshot of the values at the time. |
| 82 | Enter ingredient nutrition once and calculate/scale saved-meal totals? | “recommended” | Yes, while retaining macro-total-only presets. |
| 83 | Make check-in fields optional rather than requiring all metrics daily? | “yes” | Yes. |
| 84 | Support freeform reflection plus optional prompts? | “yes” | Yes; optional and does not block ending the day. |
| 85 | Keep Finances focused on cash flow or broader personal finance? | “recommended” | Keep income/expenses, balances, budgets, recurring fees, and investments in scope, modular; surface only relevant data in Today. |
| 86 | Manual finance entry or bank sync? | “manual for now” | Manual entry for now; no bank connections. |
| 87 | Optional category-level monthly budgets? | “yes” | Yes. |
| 88 | Track recurring charges separately from actual transactions? | “yes” | Yes. |
| 89 | Include assets and debts to calculate net worth? | “both” | Yes. |
| 90 | Track stock/ETF/crypto holdings with quotes and manual fallback? | “yes” | Yes. |
| 91 | Support multiple currencies with a reporting currency? | “reco” | Yes; preserve record currency and select a reporting currency. |
| 92 | Convert foreign-currency balances using rates? | “yes” | Yes; show rate freshness and preserve original amounts. Exact rate source is deferred to technical design. |
| 93 | When/how to refresh investment quotes? | “reco” | Refresh on portfolio open and on demand; show as-of time and retain manual fallback. |
| 94 | Save net-worth history snapshots? | “reco” | Yes; preserve history to show change over time. |
| 95 | Keep Nori as an optional assistant? | “yes” | Yes. |
| 96 | User-initiated or proactive Nori? | “reco” | User-initiated only; no background monitoring/actions. |
| 97 | Require confirmation for every Nori write? | “reco” | Yes; preview changes and confirm before applying. |
| 98 | What data/actions should Nori access? | “reco” | Read relevant data on request; propose writes only for everyday records; no destructive actions or portfolio changes. |
| 99 | Persist Nori chat threads? | “reco” | Yes; user can revisit and delete them. |
| 100 | How to control/disclose information sent to Nori's model service? | “reco” | Send only relevant context on request, disclose external processing, and let user disable Nori. |
| 101 | Should Nori ask follow-ups when a request is ambiguous? | “yes” | Yes; clarify before proposing a change. |
| 102 | Should Home show cross-domain overview without duplicating Today? | “yes” | Yes. |
| 103 | Curated or customizable Home? | “reco” | Curated default with limited hide/reorder options. |
| 104 | Quick capture available globally? | “yes” | Yes, on any page without obscuring the task. |
| 105 | Home default time horizon? | “yes” | Current week, with longer-term trends available elsewhere. |
| 106 | Quick-capture actions? | “reco” | Task, daily priority, meal, income/expense, quick note; detailed workout/check-in routes remain dedicated. |
| 107 | Short guided onboarding or direct entry? | “yes” | Short setup for essentials; optional steps can be skipped. |
| 108 | Opt-in, user-scheduled reminders? | “yes” | Yes. |
| 109 | Data export and permanent deletion? | “yes” | Yes, with deliberate confirmation for deletion. |
| 110 | Cloud sync across devices or local-only data? | “reco” | Private-account cloud sync across the user's devices. |
| 111 | Offline behavior: unavailable, cached read-only, or queue new entries? | “reco” | Show previously loaded data and queue new entries for later sync, with visible pending state. |
| 112 | Allow offline updates/check-offs as well as new entries? | “reco” | Yes; queue ordinary updates, but wait for a connection before deletions. |
| 113 | Auto-select a version or show conflict when the same record changes on two devices? | “reco” | Merge new entries; show a conflict for edits to the same existing record. |
| 114 | Which sign-in methods? | “reco” | Google sign-in plus email/password fallback. |
| 115 | PWA install or responsive website? | Initially preferred Safari-only, then asked for PWA architecture | Safari-first responsive web app, installable from Safari via Home Screen shortcut and opened standalone; no native widget. |
| 116 | Follow system appearance or provide theme choice? | “yes” | Support light and dark appearance and a device-based default. |
| 117 | By “add widget,” native widget or Home Screen shortcut? | “i meant add shortcut s” | Home Screen shortcut to the web app, not a native widget. |
| 118 | Open the shortcut in a Safari tab or standalone? | “normal app-like just follow the in architecture for a PWA rn” | Standalone app-like launch using PWA architecture. |
| 119 | Apply accessibility across the whole app? | “yes” | Yes. |
| 120 | Visual feel? | “reco” | Calm, personal, high-contrast, restrained color, clear hierarchy. |
| 121 | Compact or spacious layouts? | “reco” | Responsive density: clear on mobile, use available desktop width without cramming. |
| 122 | Which reminders should exist? | “reco” | One optional daily close reminder and optional dated-task reminders; no repeated nudges. |
| 123 | Which preferences belong in setup? | “reco” | Ask timezone, units, reporting currency; targets and day window optional. |
| 124 | Keep current stack or decide after requirements? | “reco” | Leave technology choices open until the product requirements are settled. |
| 125 | Required browser/device support? | “reco” | iPhone Safari and desktop first-class; responsive in other modern browsers. |
| 126 | Group goals by life area? | “yes” | Yes; goal areas are editable. |
| 127 | Calendar recurrence patterns? | “the current calendar recurring pattern is good for now” | Keep one-time and weekly repeats, with current class/event date bounds. |
| 128 | First release daily loop before other modules? | “yes” | Yes; start with Today, priorities, tasks/routines, and end-of-day review, then expand. |
| 129 | Migrate any existing Compass records or start fresh? | “fresh data” | Start with a fresh data set; no migration of existing records. |

All product questions covered in this interview are settled. Review the product direction above; the deferred items are implementation decisions for a later technical plan. Do not change the broader rebuild specification or start implementation until the user confirms this guide reflects their intent.
