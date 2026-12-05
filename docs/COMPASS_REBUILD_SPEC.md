# Compass Tracker — Product and Functionality Specification

> **Purpose:** Preserve the implemented product context for rebuilding Compass Tracker from scratch. This is a handoff specification, not a claim that every older planning document is current. It synthesizes the application routes, components, typed data model, security rules, integrations, and E2E scenarios in the repository as inspected on 2026-10-08.
>
> **Evidence convention:** “Implemented” means represented in the current codebase. “Documented intent” means an existing PRD/overview describes it, but implementation should be rechecked before treating it as required behavior. Where details conflict, current route/components/types/rules and tests take precedence over older prose.

## 1. Product summary

Compass is a private, single-user personal operating system delivered as a mobile-first Progressive Web App. It brings together daily planning and reflection, habit routines, to-dos, calendar, projects, goals, fitness (lifting, running, sports), nutrition, finances, and an AI assistant named Nori.

The product intent is to reduce friction in daily logging and show useful context across domains: Today summarizes the current day; Home gives longer-range activity and progress; goals can draw on existing tracking data; calendar combines schedule items and due todos; finance combines cash, portfolio, recurring costs, budgets, and transactions.

### Product principles

- Mobile-first, installable PWA with a compact, high-density but readable interface.
- Dark appearance is the primary visual identity, with restrained surfaces, clear hierarchy, and safe-area-aware layouts.
- Keep common logging actions short; use quick controls and inline updates where useful.
- Store canonical measurement values and convert for display based on user preferences.
- Anchor date-based behavior to the user’s IANA timezone and a local `YYYY-MM-DD` date.
- Keep user records isolated under their Firebase user ID and enforce access in Firestore rules.
- Confirm assistant-proposed write operations before changing user data.

## 2. Application map

### Routes

| Route | Purpose | Main persisted data |
|---|---|---|
| `/login` | Sign in with Google or email/password; onboarding/auth entry | Firebase Auth, profile |
| `/` | Home dashboard: consistency, weekly training, streaks, trends, recent PRs, money/projects/routine/todo summaries | Daily docs, sessions, PRs, todos, routines, goals, projects, finance |
| `/today` | Daily command center with Execution, Nutrition, and Daily Log tabs | Active date, daily, routines, todos, calendar, sessions, expenses |
| `/calendar` | Month grid and selected-day agenda for classes, events, and due todos | Calendar items and todos |
| `/projects` | Project directory and project-specific Kanban boards | Projects and linked todos/cards |
| `/goals` | Prioritized goals grouped by life area, with metrics and milestones | Goals plus source data used to compute metric status |
| `/nutrition` | Dedicated food and macro console | Daily docs, logged meals, favorites, targets |
| `/fitness` | Fitness hub, weekly snapshot, recent activity, activity entry points | Sessions, active program |
| `/fitness/weight-lifting` | Weight-lifting landing/entry | Program and sessions |
| `/fitness/running` | Running history/logging | Running sessions |
| `/fitness/sports` | Sports history/logging | Sports sessions |
| `/workout` | Program-aware workout landing, next-session selection, resume | Program and sessions |
| `/workout/[id]` | Active workout logger and session detail/edit flow | Session, exercise definitions, PRs |
| `/workout/program` | Active program setup/editor | Program and exercises |
| `/exercise/[id]` | Exercise detail, history, and performance context | Exercise definitions and sessions/PRs |
| `/history` | Workout and activity history | Sessions and PRs |
| `/history/[date]` | Historical sessions for a date | Sessions |
| `/check-in` | Dedicated daily check-in route/surface | Daily docs |
| `/todos` | Todos and routines hub | Todos and routines |
| `/money` | Finance console: portfolio, accounts, budgets, recurring fees, cash flow | Portfolio, accounts, expenses, budgets, recurring fees |
| `/nori` | Persistent AI chat and thread history | Nori threads/messages; tool writes to other collections |
| `/settings` | Preferences, targets, schedule, integrations, money categories, account actions | Profile, integration state, Auth |
| `/not-authorized` | Access-denied destination | None |

Protected app routes use a shared authenticated shell. Route availability and historical docs should be revalidated during rebuild; not every older PRD lists all newer routes.

### Navigation

- Desktop: collapsible sidebar with Today, Home, Calendar, Projects, Goals; tracking links for Nutrition, Fitness, Todos, Finances; utility links for Nori and Settings.
- Mobile: bottom tabs for Today, Home, Nutrition, Fitness; a More sheet exposes Goals, Calendar, Projects, Todos, Finances, Nori, and Settings.
- Fitness and workout subroutes count as Fitness-active navigation; nested routes retain active section styling.
- Shared app layout owns page width, desktop sidebar offset, mobile top safe-area inset, and bottom-tab clearance.

## 3. Core daily experience

### 3.1 Today page

Today is a day-scoped dashboard. It has three main tabs:

1. **Execution:** time-of-day context/progress, calendar agenda for the day, scheduled workout, routine checklist, and open/due/overdue todos. It includes a habit-management flow and quick todo completion. Overdue and due-today tasks can be surfaced together for attention.
2. **Nutrition:** calorie and macro progress for the selected day (protein, carbohydrates, fat), with a shortcut into food logging.
3. **Daily Log:** bodyweight, sleep, mood, hydration/steps and other check-in fields, plus short reflection fields for current struggles, wins, and tomorrow’s plan.

Date behavior:

- The user can inspect/backfill a prior date with a date picker and return to today.
- A user-controlled active day supports late-night logging without automatic midnight rollover. Starting and ending the active day changes this tracking anchor; ending prompts confirmation.
- Daily data is keyed by local date in the configured timezone.
- Today may combine the active day’s routines/todos/check-in with workout and calendar context.

Inline logging behavior:

- Quick fields save values to the daily document; reflection fields expose saving/saved feedback.
- Mood and rating controls use a five-point scale where applicable.
- The time-of-day banner and awake progress derive from profile wake and bed times.
- A compact finance summary can show today’s income/expense context.

### 3.2 Home dashboard

Home is the overview layer rather than the detailed logger. Implemented dashboard components include:

- Consistency/habit/workout/nutrition indicators.
- Workout streak and check-in streak summaries.
- Weekly training volume and volume by muscle group.
- Activity heatmap, mini trends, and recent personal records.
- Today summary and weekly summary cards.
- Todo, routine, project, and money summaries.
- Goal/status banner and empty states.

Exact formulas and lookback windows are implemented in `src/lib/dashboard/*` and dashboard components; preserve those only after deciding whether the existing calculations match the new product direction.

## 4. To-dos, routines, and projects

### 4.1 To-dos

To-dos are one-shot tasks, optionally attached to projects. A task can have title, note, open/done state, priority (low/medium/high), due date, and recurrence (none/daily/weekly). Completion timestamp is tracked. Completing a recurring todo creates the next occurrence with a bumped due date. Tasks can appear in Today and Calendar when due dates exist.

On `/todos`, users can create, edit, complete/reopen, delete, filter or organize tasks. Project cards use this same todo model, adding project membership, column, order, and optional completion-column metadata. Keep Calendar’s task editing scoped to the specific agenda item; the full task editor belongs in Todos/Projects.

### 4.2 Routines (persistent habits)

Routines are persistent scheduled habits, distinct from recurring todos. Each has a name, active/paused state, selected weekdays (Sunday `0` through Saturday `6`), time-block assignment, order, and a date-to-completion map. Checking off a routine stores completion for a local date; missed unscheduled days do not break a streak. A scheduled current day that is not yet complete is treated as still in progress for streak calculation.

Routine features include:

- Daily, weekday, weekend, and custom weekday schedules.
- Grouping into ordered time blocks. Defaults: Morning, Midday, After Workout, Evening, Before Bed, Anytime.
- Create/edit/pause/delete and reorder routines; completion toggle for the selected day.
- Current and best streak calculations, schedule labels, and completion heatmap.
- Editable time-block definitions (labels/icons/order); deleted or unknown assignments fall back to Anytime/last block.
- Today embeds routine completion, while `/todos` has a dedicated routines view.

### 4.3 Projects and Kanban

Projects provide a higher-level container and Kanban workflow using project-linked todos as cards.

Project types:

- **Dev:** optional description, repository URL, tech stack.
- **Content:** optional topic and one or more platforms (YouTube, TikTok, Instagram, X, blog, newsletter, podcast).

Project capabilities:

- Create and edit project metadata and columns; define column names/order.
- Overview with project search, type filter, active/archived state, summary stats, next milestone, and project-specific metadata.
- Open a project board, add cards, optionally reveal details, set note/due date/priority/recurrence, and drag/reorder cards and columns.
- Move cards across columns; optionally route completed cards to a designated completed column.
- Archive/unarchive and delete with in-app confirmation. Archiving is distinct from deleting. Deleting a project must account for linked todos (the current implementation has a detach/delete handling path; inspect it before rebuilding).
- Stable fractional ordering helpers are used to place cards between neighboring cards; provide reorder fallback/normalization if order gaps are exhausted.
- Project branding/metadata presentation varies by project type.

## 5. Goals

Goals are life-area priorities grouped into Fitness, Nutrition, Habits, Money, and Personal. Each area has its own priority ranking, and the UI emphasizes one top priority per area.

### Goal lifecycle and UI

- Guided multi-step creation: choose life area, define the priority/title, set a primary metric and optional supporting metric, then add deadline/note and review.
- Goal state: `active`, `later`, or `completed`.
- Status: `on_track`, `ahead`, `behind`, `off_track`, `needs_data`, `blocked`, or `done`.
- Optional deadline, note, milestones with due dates and completion toggles, one primary metric, and supporting metrics.
- Update goal state/status and metric values; reorder priority within an area; delete goal.

### Metric sources

Metrics can be manual or computed from app data: bodyweight, workouts per week, average calories, average protein, average steps, average sleep, routine completion, and budget spending. Metric direction is at-least, at-most, or reach. Units/labels and targets are stored with each metric. Current values are evaluated into goal status and displayed as metric pills/status chips.

Before a rebuild, define and document each source’s exact sampling window and status thresholds from the current `useMetricSnapshot` implementation; older prose lists sources but not all calculation semantics.

## 6. Calendar and planning

Calendar is a month grid with month navigation, Today shortcut, add action, selected-day agenda, and compact event/class/todo previews in cells. Chips convey item type and title when space allows; cap visible items and show `+N` overflow while keeping cell heights stable. Agenda orders timed entries by time and places untimed events afterward.

### Calendar item types

- **Class:** title, weekday set, start/end time, optional location, optional start/end date, active flag. Repeats on selected weekdays within date bounds.
- **Event:** title, optional date, optional weekly recurrence weekdays, optional start/end time and location, active flag. One-time or weekly.
- **Todo:** existing todo with due date; only due-dated todos appear. Agenda can complete it and edit/delete the selected item.

One add/edit modal supports Class/Event/Todo creation. Editing locks the type to the selected item. Mobile modal is fullscreen/near-fullscreen and safe-area-aware; desktop is centered and bounded. Destructive actions use an app confirmation dialog, not browser `confirm`.

### Google Calendar import

Settings includes Google Calendar connection and import controls. The integration stores selected calendar IDs and sync-window bounds; imported calendar records retain external source/calendar/event/instance IDs, URL, updated time, and last sync time. Imported events are marked as externally sourced so sync can identify/update them. The integration has connected/disconnected/error status, account identity, last-sync time/error. Rebuild needs OAuth callback, token handling/storage, selected calendar management, and repeat/instance behavior from `src/lib/integrations/googleCalendar.ts`, `src/lib/server/googleCalendar.ts`, API routes, and token crypto. Treat this as an import/sync integration, not necessarily two-way editing.

## 7. Fitness and workout tracking

### 7.1 Fitness hub and activity types

Fitness hub offers entry points for weight lifting, running, and sports, plus weekly active time, distance, activity count, and recent activity. Activities share a session collection with `activityType` values `weight_lifting`, `running`, or `sports`.

**Running** stores activity name, local date, duration, distance (km), pace (min/km), run type (`easy`, `tempo`, `intervals`, `long_run`, `general`), optional intensity/calories/notes. Logger and history are available under `/fitness/running` and from a modal entry point.

**Sports** stores sport name, game mode (`casual` or `match`), match outcome (`win`, `loss`, `draw`, `none`), score, opponent, duration, intensity, calories, notes, and date. Dedicated logger/history route and modal entry point exist.

### 7.2 Strength program

The active program is a single `program/active` document with a name and ordered sessions. Each session has stable ID, display name, and planned exercises. A planned exercise has exercise ID/name snapshot, target set count, rep range, order, and optional coaching notes (max 500 chars at edit input).

Scheduling supports:

- Optional custom day-of-week map (`0` Sunday through `6` Saturday) to a session ID or explicit rest (`null`).
- Default day mapping when no custom entry: Monday session 1, Tuesday session 2, Wednesday rest, Thursday session 3, Friday session 4, Saturday/Sunday rest. Slots beyond program length are rest, never modulo-wrapped.
- Rotation view that picks the least-recently completed program session; never-completed sessions first, then oldest completed, with stable program order for ties.
- Seeded upper/lower program templates and first-run seed data.

### 7.3 Workout start and active logging

- Start the next scheduled/rotation workout; create an `in_progress` session with start timestamp and a per-session snapshot of planned exercises.
- Resume an in-progress workout from a resume banner.
- Add a planned or quick-added exercise; search/pick from exercise library; swap exercise with suggested substitutes; add/remove/reorder exercises; edit planned sets, rep range, and notes for the current session only.
- Log sets with exercise, canonical kg weight, reps, optional RPE 1–10, order, PR flag; input controls support increments/steppers and display kg/lb based on preference.
- Prefill prior working weights/reps from the latest completed session per exercise; show recent exercise selections.
- Placeholder anchor sets allow a quick-added exercise to appear before a real set exists; prune placeholders on finish so they do not pollute history or PR calculation.
- Finish session computes duration from started/finished timestamps, finalizes status/timestamps, and detects PRs.
- Discard marks an unfinished session `discarded` while retaining it for audit; discarded sessions should be hidden from normal feeds.
- An in-progress session older than 24 hours is auto-finalized on recovery; placeholder sets are removed and PR detection is best-effort.
- Completed sessions remain editable for 48 hours, then are read-only.
- History can show session details by date. Exercise detail includes historical performance and e1RM graph.

### 7.4 Exercise library and records

Exercise definitions include name, primary muscle, category (compound/isolation/accessory/cardio/other), seeded/custom source, API source/API ID, GIF URL, instructions, equipment, secondary muscles, aliases, archived flag, and creation timestamp. Archived exercises disappear from pickers but continue resolving in historical sets and PRs.

- App-seeded master list with muscle mapping and program template support.
- User custom exercise IDs are slug-derived and custom exercises are stored per user.
- ExerciseDB-backed search/import route; search results can include media/instructions/equipment.
- Substitute suggestions draw on master exercise metadata/muscle group.
- PRs are denormalized per-user records containing exercise name/ID, weight/reps/e1RM, session ID, local date, and timestamp. Current code computes estimated 1RM using the implemented formula; verify `src/lib/pr.ts` and `src/lib/workout/finishSession.ts` before copying the exact equation.

## 8. Nutrition and daily check-ins

Daily record fields include bodyweight kg, sleep hours and quality (1–5), calories, protein/carbs/fat grams, water ml, steps, mood (1–5), note, struggles, wins, plan for tomorrow, and logged meals.

Nutrition functions:

- Profile-level calorie/protein/carbohydrate/fat targets.
- Daily macro totals and progress against targets; macro ratio chart.
- Meal logger with meal category (breakfast/lunch/dinner/snack), name, calories, protein, carbs, fat, timestamp.
- Favorite food library and modal for choosing/reusing foods; favorites store macro values.
- Portion scaling and food entry behavior are described in the PRD; inspect current `MealLogger` and food library before reproducing exact controls.
- Historical day inspection/backfill through Today and dedicated Nutrition route.
- Unit conversion for bodyweight display; canonical stored bodyweight is kg.

## 9. Money and personal finance

The Money page combines portfolio, balances, budgets, recurring fees, and cash flow. Currency is user-configurable, defaults in code/helpers to PHP where applicable (older docs say USD), and monetary transaction/account/budget values are stored in minor units. Preserve per-record currency and avoid assuming all values share a currency without conversion logic.

### 9.1 Accounts and balances

Account records have name, type (`checking`, `savings`, `credit`, `emergency`, `cash`), balance in minor units, currency, and update time. The UI allows creating/editing/removing accounts and quick balance updates. Credit/debt balances may be negative; net worth handling should follow actual sign conventions in the page.

### 9.2 Portfolio

Holding fields: ticker, display name, optional shares/units, optional direct total amount, optional USD amount, optional average cost basis per share, category (`stock`, `etf`, `crypto`, `cash`, `other`), timestamps.

- Add/edit/delete holdings.
- Quote endpoint: `/api/finance/quote?symbols=...`; client derives current position values and changes when quote fields are available.
- Portfolio tab presents holdings and category allocation visualization; asset categories include stocks, ETFs, crypto, cash, other.
- Quote route uses Yahoo Finance proxy logic and in-memory caching in current implementation. PRD mentions Finnhub fallback and stale-while-revalidate; verify route before assuming fallback exists.

### 9.3 Cash flow transactions

Expense record fields: positive amount in minor currency units, currency, `kind` (`expense` or `income`), category string, optional note, local date, timestamp metadata. Sign is determined by kind. Seeded categories include food, groceries, transport, rent, utilities, subscriptions, entertainment, health, shopping, savings, income, and other; users can add custom categories (lowercase, max 32 characters per profile schema description).

- Add income/expense, choose category, date, and note; browse transaction history and summaries.
- Month/day/kind filters and totals are used by page and Nori read tools.
- Category management lives in settings; category normalization maps display strings to stable identifiers.

### 9.4 Budgets and recurring fees

- Budget records include name, mode (`allowance` or `monthly`), amount/currency, start/end dates, active flag. Only one active budget is used for spending dashboard; legacy profile-level category caps may also exist.
- Recurring fees include name, positive amount, currency, category, cadence (`weekly`, `monthly`, `yearly`), optional billing day or month/day, optional next due-date override, active flag, note.
- Money UI includes budget section and recurring-fee manager. Budget spend is also a supported goal metric.

## 10. Nori AI assistant

Nori is a persistent chat assistant scoped to the user’s Compass data. It uses a server API route to call OpenRouter with a configurable model; the historical default in project docs is `anthropic/claude-haiku-4-5`. The UI supports thread list/history, streaming responses, rendered Markdown, and tool-call cards/results. Threads are titled from the first user message and ordered by latest message.

### Read tools (execute without write confirmation)

- List todos by open/done/all and limit.
- List routines with schedule, active status, current/best streak, and done-today.
- List expenses/income for a month/day and kind.
- Read a check-in for a date.
- List recent workouts with date, name, set count, and brief summary.
- Get multi-domain summary for today/week/month.

### Write tools (must present confirmation before execution)

- Add todo; complete todo by title match.
- Add expense/income.
- Add routine with schedule/time block; check off a routine.
- Merge check-in fields for date.
- Log food/meal with macros and category.

The executor validates/parses tool arguments and applies writes through the same user-scoped data conventions. Tool call records include confirmed/executed state. Errors and tool results should be visible in chat history. Do not imply Nori can modify arbitrary collections; its current tool registry is the supported capability boundary.

## 11. Settings, onboarding, and account

### Onboarding

First sign-in creates/loads the profile and offers an onboarding wizard. It gathers the profile choices/targets needed to seed the app and marks `onboarded` when completed. App seeding provisions base exercises/program/profile defaults; inspect `OnboardingWizard`, `seed.ts`, and providers for exact steps/defaults.

### Settings sections

- **Appearance:** local per-device appearance preferences/runtime; settings description explicitly says these are local UI preferences.
- **Preferences:** metric/imperial display units and IANA timezone for daily date anchoring.
- **Targets:** nutrition targets and bodyweight/weekly gain targets.
- **Schedule:** wake/bed day window and daily reminder settings.
- **Integrations:** Google Calendar connection, calendar selection, sync window/status.
- **Money:** custom expense categories, currency context, recurring fees.
- **Account:** current email/session and sign out.
- **Danger zone:** wipe/reset user data flow with in-app confirmation.

Notifications are opt-in and use browser/PWA notification APIs. Daily check-in reminder has a local reminder time (default documented as 21:00); reminders only work while a Compass tab is open, not as guaranteed server push. Wake/bed defaults documented in types are 07:00 and 23:00.

## 12. Data model and storage contract

All product data is under `users/{uid}/...`; exact typed path builders are in `src/lib/db/paths.ts`. Core collections/documents:

| Collection/document | Domain |
|---|---|
| `profile/profile` | Name, units, timezone, targets, currency, schedule, categories, onboarding, active day, favorites |
| `program/active` | Active strength program and sessions/schedule |
| `exercises/{exerciseId}` | User exercise definitions and imported exercise metadata |
| `sessions/{sessionId}` | Lifting/running/sports records and lifecycle |
| `daily/{YYYY-MM-DD}` | Daily nutrition, bodyweight, sleep, mood, water, steps, notes/reflection, meals |
| `prs/{prId}` | Denormalized personal records |
| `todos/{todoId}` | One-shot tasks and project cards |
| `routines/{routineId}` | Scheduled habit and completion history |
| `projects/{projectId}` | Project metadata and Kanban columns |
| `goals/{goalId}` | Prioritized goal, metrics, status, milestones |
| `calendarItems/{itemId}` | Classes/events and external import metadata |
| `integrations/{provider}` | Google Calendar connection/sync configuration |
| `expenses/{expenseId}` | Income/expense transactions |
| `budgets/{budgetId}` | Allowance/monthly budget periods |
| `recurringFees/{feeId}` | Recurring charges/subscriptions |
| `portfolio/{holdingId}` | Investment/cash holdings |
| `accounts/{accountId}` | Liquid accounts and debts |
| `nori/threads/{threadId}` + nested `messages/{messageId}` | Assistant conversation history |

### Canonical conventions

- Weight stored in kg; display can be kg/lb.
- Water stored in ml; protein/carbs/fat stored in grams.
- Currency amounts stored in minor units unless a field explicitly represents shares/price/direct amount; currency code accompanies financial records.
- `localDate` is ISO `YYYY-MM-DD` in the profile timezone and drives daily ordering/rollover.
- Server timestamps (`createdAt`, `updatedAt`, `date`, etc.) support audit/order but do not replace local date.
- Routine completion is a `YYYY-MM-DD -> true` map.
- Calendar weekday numbering is Sunday `0` through Saturday `6`.

Consult `src/lib/db/types.ts` as the full schema reference; its optional and backwards-compatible fields matter for migration/import.

## 13. Authentication, security, and privacy

- Firebase Authentication supports Google and email/password.
- Auth gate protects app routes; unapproved user route exists.
- Current Firestore rules are default-deny, owner-scoped by `request.auth.uid == uid`, and apply an email allowlist. Valid writes are field/range-checked where validators exist.
- User data is scoped to a single user tree; a user cannot read another UID’s subtree.
- Client Firebase configuration is public config, not a secret. Enforcement belongs in Auth and Firestore rules.
- Nori API key and Google OAuth/token cryptography are server-only secrets. Never expose them in client bundles.
- Finance quote endpoint is a proxy boundary for remote market data.
- Account data wipe is available from the Danger Zone; explicitly enumerate dependent subcollections when rebuilding because Firestore parent deletion does not recursively remove descendants automatically.

Review current `firestore.rules` for validators and exact allowlist before porting. `docs/FIRESTORE_RULES.md` has older statements and should not be copied blindly if it conflicts with the deployed/current rules.

## 14. PWA, offline, and responsive behavior

- Web manifest names the installed app Compass, uses standalone display, portrait orientation, dark theme/background, and 192/512 icons including maskable icon.
- App metadata supports Apple web app installation and safe-area viewport fitting.
- Service worker is registered in production; update UI indicates a new version is ready.
- Offline indicator communicates connectivity state. Offline persistence/write guarantees should be confirmed rather than assumed.
- Install prompt supports adding the app to a home screen.
- Layout provides desktop sidebar and mobile bottom navigation; mobile overlays/sheets respect safe areas and body scroll lock.
- Branded Compass loader, skeletons, reusable dialogs/sheets, and press/focus affordances are part of the shared UI system.

## 15. External services and server routes

| Endpoint/integration | Responsibility |
|---|---|
| `/api/nori` | Calls configured LLM provider/OpenRouter; streaming and tool-call protocol |
| `/api/finance/quote` | Market quote lookup/proxy for portfolio symbols |
| `/api/exercises/search` | Search/import exercise catalog data |
| `/api/integrations/google-calendar/*` | Google Calendar OAuth callback/sync endpoints |
| Firebase Auth/Firestore | Authentication and user-scoped storage |
| Vercel | Hosting/deployment described by existing deployment guide |

Environment variables and deployment procedures are documented in `docs/DEPLOYMENT.md` and `projectinfo.md`; verify those values against the actual hosting project before rebuilding or deploying.

## 16. Existing verification surface

The repository includes Playwright E2E coverage for auth, smoke navigation, mobile navigation, Today, todos, goals, calendar, settings, finance, and fitness activity logging; Firestore rules tests cover owner/allowlist and validation behavior. Existing tests are useful behavioral evidence but do not guarantee complete coverage. Particularly useful scenarios to preserve:

- Authenticated shell, denied user flow, sign out.
- Mobile More navigation and primary tab activation.
- Create/edit/delete/complete calendar class, event, and todo; weekly occurrence and month-chip preview.
- Goals creation/metric progression and active state.
- Todo and routine management/completion.
- Finance account/holding/transaction/budget paths.
- Run/sports logging and activity history.
- Settings persistence for units, timezone, targets, categories, notifications, integrations.

## 17. Known inconsistencies and rebuild decisions

Resolve these deliberately instead of inheriting drift:

1. **Name:** README says Personal Tracker; package, manifest, app metadata, logo, and current project overview say Compass. Product identity is Compass Tracker.
2. **Scope:** Older README/PRD centers on fitness/check-ins; current code includes projects, goals, calendar, running/sports, richer finance, and active-day control.
3. **Single-user vs allowlist:** Docs describe single-user and hard-coded allowlist, but older security docs mention app/rules enforcement differences. Inspect actual auth gate and rules, then make one authoritative policy.
4. **Currency default:** Types and helpers have defaults that vary across docs (USD in older schema/PRD, PHP in current formatter/UI paths). Choose an explicit default and conversion policy.
5. **Fitness schedule:** Older docs describe fixed weekday mapping; current helper also supports custom mapping and rotation-based next workout. Decide which is the product’s canonical scheduler.
6. **Market data:** Finance PRD describes Yahoo plus Finnhub fallback/cache semantics; actual route should be checked for currently implemented providers, caching lifetime, and returned fields.
7. **Nori scope/model:** Project blueprint names OpenRouter/Claude Haiku 4.5 and broad capabilities; current tool registry is the definitive supported set. Keep provider/model configurable.
8. **Google Calendar:** Current model carries imported-event identity and integration status; define sync direction, recurrence exceptions, refresh/token expiry, and deletion behavior explicitly.
9. **Offline:** PWA/service worker and offline indicator exist, but do not promise conflict-safe offline edits unless designed and tested.
10. **PR/e1RM:** Preserve exact current formula and update/recompute semantics only after reading `pr.ts`, `finishSession.ts`, and recompute logic.

## 18. Suggested rebuild sequence

This is a dependency-oriented suggestion, not a scope reduction:

1. Identity, design tokens, auth, profile, timezone/date conventions, Firestore rules.
2. Shared app shell, navigation, active-day control, reusable modal/sheet/confirmation primitives.
3. Core data layer and seed/migration strategy; then Today, daily check-in, routines, and todos.
4. Calendar and project/task relationships; then goals and metric aggregation.
5. Exercise catalog, workout program/sessions, history, PR calculations; then running/sports.
6. Nutrition targets/favorites/meal logging.
7. Finance data, currency rules, cash flow, budgets/recurring fees, portfolio quote integration.
8. Google Calendar import and Nori with explicit scopes and confirmation rules.
9. PWA install/update/offline behavior, accessibility/responsive polish, end-to-end regression suite.

Before coding from this document, read source files named below for any behavior requiring exact formulas, validation, or edge cases.

## 19. Source map for future implementation

- **App shell/auth/PWA:** `src/app/(app)/layout.tsx`, `src/components/SidebarAwareMain.tsx`, `Sidebar.tsx`, `BottomTabBar.tsx`, `src/lib/auth/*`, `src/components/auth/*`, `src/components/PwaRuntime.tsx`, `public/sw.js`.
- **Today/day state:** `src/app/(app)/today/page.tsx`, `src/lib/day/ActiveDayProvider.tsx`, `src/lib/today/timeOfDay.ts`.
- **Todos/routines/projects:** `src/components/todos/*`, `src/app/(app)/todos/page.tsx`, `src/app/(app)/projects/page.tsx`, `src/lib/projects/kanban.ts`, `src/lib/routines/helpers.ts`.
- **Goals/calendar:** `src/app/(app)/goals/page.tsx`, `src/app/(app)/calendar/page.tsx`.
- **Fitness/workout:** `src/app/(app)/fitness/*`, `src/app/(app)/workout/*`, `src/lib/workout/*`, `src/lib/pr.ts`, `src/lib/data/*`.
- **Nutrition/check-in:** `src/app/(app)/nutrition/page.tsx`, `src/app/(app)/check-in/page.tsx`, `src/components/checkin/*`.
- **Finance:** `src/app/(app)/money/page.tsx`, `src/components/money/*`, `src/lib/money/*`, `src/app/api/finance/quote/route.ts`.
- **Nori:** `src/app/(app)/nori/page.tsx`, `src/components/nori/*`, `src/lib/nori/*`, `src/app/api/nori/route.ts`.
- **Settings/integrations:** `src/app/(app)/settings/page.tsx`, `src/components/settings/*`, `src/lib/integrations/googleCalendar.ts`, `src/lib/server/googleCalendar.ts`, `src/lib/server/tokenCrypto.ts`.
- **Schema/security:** `src/lib/db/types.ts`, `paths.ts`, `converters.ts`, `seed.ts`, `firestore.rules`.
- **Existing tests:** `tests/e2e/*`, `tests/firestore-rules.test.ts`.
