# Compass (Personal Tracker) — Comprehensive Project Blueprint

> **Purpose of this document**: This file is a self-contained, detailed reference manual for Compass (Personal Tracker). It is designed to give AI assistants, developers, and tools complete context on the application's architecture, database schemas, feature set, routing structure, security model, and development workflows without requiring deep directory scans or code exploration.

---

## 1. Project Overview & Core Philosophy

**Compass** (repo name: `personal-tracker`) is a private, single-user Progressive Web App (PWA) designed for personal life tracking, fitness logging, financial tracking, executive productivity, and AI-assisted task execution.

- **Design Target**: Mobile-first single-column layout (max width ~420px on mobile, responsive desktop view).
- **Primary Units**: Weights in **kg**, water in **ml**, protein/carbs/fat in **g**, currency stored in **minor units (cents)**. Display layer handles unit conversions based on profile preferences.
- **Date Anchoring**: All daily data is anchored to ISO `localDate` strings (`YYYY-MM-DD`) in the user's IANA timezone.
- **Security & Multi-Tenancy**: Single-user design with hard-coded allowlist enforcement both at the Next.js app shell level and Cloud Firestore security rules level.

---

## 2. Technology Stack & Key Dependencies

- **Framework**: Next.js 14.2.5 (App Router, React 18, TypeScript 5.5)
- **Styling**: Tailwind CSS 3.4, Vanilla CSS keyframes (glassmorphism UI, custom animations)
- **Backend & Database**: Firebase 10.13.0 (Authentication & Cloud Firestore)
- **State & UI Utilities**:
  - Lucide React (icons)
  - Recharts 2.12 (interactive net worth, macro, and workout volume charts)
  - date-fns 3.6 (date arithmetic & localDate formatting)
  - `@dnd-kit/core` & `@dnd-kit/sortable` (drag-and-drop routine/task reordering)
  - Radix UI primitives (`@radix-ui/react-dialog`, `dropdown-menu`, `popover`, `progress`, `scroll-area`)
- **AI Integration**: OpenRouter API (`anthropic/claude-haiku-4-5`) for Nori AI assistant
- **Financial Quotes**: `/api/finance/quote` (Yahoo Finance API proxy with 5-minute memory caching)
- **Testing**:
  - Playwright 1.60 (E2E browser tests)
  - `@firebase/rules-unit-testing` 3.0 (Firestore security rules unit tests)
- **Hosting & Deployment**: Vercel (Auto-deploys from `main`) + Firebase CLI for security rules

---

## 3. Environment Variables & Configuration

Configuration settings are stored in `.env.local` (local dev) and Vercel environment variables (production).

| Variable Name | Required | Description |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Yes | Firebase web project API key |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Yes | `<project-id>.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Yes | Firebase project ID |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Yes | `<project-id>.appspot.com` |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Yes | Firebase numeric sender ID |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Yes | Firebase web app ID (`1:...:web:...`) |
| `NEXT_PUBLIC_ALLOWED_EMAILS` | Yes | Comma-separated list of authorized email addresses |
| `NORI_OPENROUTER_KEY` | Server | API Key for OpenRouter to power Nori AI Assistant |
| `NORI_MODEL` | Server | Model identifier (defaults to `anthropic/claude-haiku-4-5`) |
| `NORI_MAX_TOKENS` | Server | Response cap for Nori (defaults to `2048`) |
| `NEXT_PUBLIC_APP_URL` | Optional | App URL for headers/referers (defaults to `https://compass.local`) |

---

## 4. Application Routes & Page Modules

All protected app routes live under the `(app)` route group in `src/app/(app)/` and are wrapped by `AuthGate.tsx`.

```
src/app/
├── (auth)/
│   ├── login/               # Sign-in page (Google OAuth + Email/Password)
│   └── not-authorized/      # Shown when an unlisted user signs in
├── (app)/
│   ├── page.tsx             # Home Hub (Dashboard: volume, rings, streak stats)
│   ├── today/               # Today Hub (3 Smart Tabs: Execution, Nutrition, Check-in)
│   ├── workout/             # Active workout logging & session execution
│   ├── exercise/            # Exercise library & custom exercise creation
│   ├── history/             # Historical workout sessions & PR tracking
│   ├── money/               # Net Worth, live stock portfolio & cash flow console
│   ├── nori/                # Nori AI streaming chat interface
│   ├── todos/               # To-do lists & morning routines management
│   ├── check-in/            # Daily metric check-in (bodyweight, sleep, mood)
│   ├── nutrition/           # Dedicated nutrition & macro target console
│   └── settings/            # User profile, units, timezone, & theme settings
└── api/
    ├── finance/quote/       # Live market quote proxy (5-min cache)
    ├── nori/                # OpenRouter proxy for Nori assistant
    └── exercises/           # Exercise search & ExerciseDB helper
```

---

## 5. Hub Specifications & Core Features

### 5.1 Dashboard (`/`)
- **Consistency Rings**: Visual progress for daily habits, workout completion, and nutrition compliance.
- **Weekly Volume**: Aggregated tonnage lifted during the current week.
- **Streak Tracker**: Consecutive days with completed check-ins or workouts.

### 5.2 Today Hub (`/today`)
Features a 7-day DatePicker scrubber header permitting historical inspection and backfilling across 3 focus tabs:
1. **⚡ Execution**: Daily morning habits checklist + active to-dos with inline "Manage Habits" drawer.
2. **🥗 Nutrition**: Daily macro progress (Calories, Protein, Carbs, Fat) vs targets, plus fast meal logger.
3. **📋 Daily Check-in**: Bodyweight, sleep duration & quality, mood, energy, water intake, and daily notes/wins.

### 5.3 Workout Module (`/workout`, `/exercise`, `/history`)
- **Program Rotation**: Upper A / Lower A / Upper B / Lower B session scheduling.
- **Set Logger**: Tracks weight (kg), reps, RPE (1–10), set order, and pre-fills previous weights from past sessions.
- **PR Engine**: Automatic e1RM (estimated 1-rep max) calculation via `weight * (1 + reps / 30)` and automatic PR badge generation.
- **Exercise Library**: App-seeded exercises + custom user exercises + ExerciseDB integration.

### 5.4 Finance Module (`/money`)
- **Net Worth Banner**: Total Net Worth = `Liquid Cash + Live Stock/ETF Portfolio - Liabilities`.
- **Live Stock Portfolio**:
  - Live quote fetching via `/api/finance/quote?symbols=VOO,AAPL,BTC-USD`.
  - Position calculation: `Shares * Live Price` + Today's P&L change (`+$142.50 (+1.8%)`).
  - Interactive SVG Donut chart categorizing assets (*Equities, ETFs, Cash, Crypto*).
- **Liquid Accounts**: Checking, Savings, and Emergency Fund cards with 1-tap balance editing.
- **Cash Flow Logger**: Categorized daily income & expense tracking (*Food, Transport, Bills, Salary*).

### 5.5 Nori AI Assistant (`/nori`)
- **Streaming Chat**: Server-sent events (SSE) streaming responses from OpenRouter.
- **Client-Side Tool Calling**: Nori can issue read/write tool requests. Reads execute automatically; writes present a user confirmation dialog before updating Firestore.
- **Capabilities**: Searching exercises, logging meals, inspecting workout history, adding to-dos, updating check-in metrics.

---

## 6. Firestore Database Architecture & Schemas

All user data is isolated under `/users/{uid}/...` subcollections.

### 6.1 Collection Paths & Models

#### `users/{uid}/profile/profile`
```typescript
export interface Profile {
  displayName: string;
  unitSystem: "imperial" | "metric";
  proteinTargetG: number;
  weeklyGainLb: number;
  timezone: string;
  currency?: string;                 // ISO 4217 code (default: "USD")
  budgets?: Record<string, number>;  // Monthly category caps in minor units
  routineTimeBlocks?: RoutineTimeBlock[];
  customCategories?: string[];
  onboarded?: boolean;
  notificationsEnabled?: boolean;
  reminderTime?: string;              // "HH:MM" 24-hr format
  wakeTime?: string;                  // "HH:MM" 24-hr wake time
  bedTime?: string;                   // "HH:MM" 24-hr bed time
  calorieTargetKcal?: number;
  carbTargetG?: number;
  fatTargetG?: number;
  favoriteFoods?: FavoriteFood[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `users/{uid}/daily/{dateId}` *(dateId format: YYYY-MM-DD)*
```typescript
export interface DailyDoc {
  localDate: LocalDate;
  bodyweightKg?: number;
  sleepHours?: number;
  sleepQuality?: number;            // 1 to 5
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  waterMl?: number;
  steps?: number;
  mood?: number;                    // 1 to 5
  note?: string;
  struggles?: string;
  wins?: string;
  planTomorrow?: string;
  loggedMeals?: LoggedMealItem[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `users/{uid}/sessions/{sessionId}`
```typescript
export interface LoggedSet {
  exerciseId: string;
  weightKg: number;
  reps: number;
  rpe?: number;                     // 1 to 10
  isPR?: boolean;
  order: number;
}

export interface SessionDoc {
  localDate: LocalDate;
  name: string;                     // e.g. "Upper A"
  sets: LoggedSet[];
  plannedExercises?: PlannedExercise[];
  durationMin?: number;
  notes?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `users/{uid}/prs/{prId}`
```typescript
export interface PRDoc {
  exerciseId: string;
  exerciseName: string;
  weightKg: number;
  reps: number;
  e1RMKg: number;
  sessionId: string;
  localDate: LocalDate;
  createdAt: Timestamp;
}
```

#### `users/{uid}/todos/{todoId}`
```typescript
export interface TodoDoc {
  title: string;
  done: boolean;
  note?: string;
  priority?: "low" | "medium" | "high";
  dueDate?: LocalDate;
  recurrence?: "none" | "daily" | "weekly";
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `users/{uid}/expenses/{expenseId}`
```typescript
export interface ExpenseDoc {
  amountMinor: number;              // Amount in cents
  currency: string;
  kind: "expense" | "income" | "transfer"; // Transfers never count as spending or income
  accountId?: string;               // Linked account; the source account for a transfer
  accountName?: string;
  accountBalanceDeltaMinor?: number; // Signed change to accountId (negative for a transfer)
  accountBalanceCurrency?: string;
  toAccountId?: string;             // Transfer only: destination account
  toAccountName?: string;
  toAccountBalanceDeltaMinor?: number; // Transfer only: positive change to toAccountId
  toAccountBalanceCurrency?: string;
  category: string;                 // "cash-withdrawal" or "transfer" for transfers
  localDate: LocalDate;
  note?: string;
  createdAt: Timestamp;
}
```

#### `users/{uid}/portfolio/{holdingId}`
```typescript
export interface PortfolioHoldingDoc {
  ticker: string;                   // e.g. "VOO", "AAPL", "BTC-USD"
  name: string;
  shares: number;
  costBasisPerShare?: number;
  category: "stock" | "etf" | "crypto" | "other";
  updatedAt: Timestamp;
}
```

#### `users/{uid}/accounts/{accountId}`
```typescript
export interface AccountBalanceDoc {
  name: string;
  type: "checking" | "savings" | "credit" | "cash";
  balanceMinor: number;             // Amount in cents
  currency: string;
  updatedAt: Timestamp;
}
```

---

## 7. Security Rules & Access Control

- **Security Rules File**: `firestore.rules`
- **Rule Principle**: Default deny at root; all documents must be under `users/{uid}/...`.
- **Validation Functions**: `isOwner(uid)` checks that:
  1. `request.auth != null`
  2. `request.auth.uid == uid`
  3. `request.auth.token.email` is on the hardcoded allowlist in `firestore.rules`.
- **Field-level Validators**:
  - `dailyValid()`: Validates numeric bounds for bodyweight, sleep, calories, macros, steps, and mood.
  - `sessionValid()`: Ensures sets list structure and metadata shape.
  - `expenseValid()`: Restricts amount range (`0..100,000,000` minor units) and category strings.
  - `todoValid()`, `routineValid()`, `programValid()`, `exerciseValid()`, `prValid()`, `profileValid()`.

---

## 8. Directory & File Structure Map

```
personal-tracker/
├── docs/
│   ├── PRD.md                       # Master Product Requirements Document
│   ├── PRD_FINANCE.md               # Financial Module PRD & API Spec
│   ├── DEPLOYMENT.md                # Vercel & Firebase deployment guide
│   └── FIRESTORE_RULES.md           # Security rules editing & deploy flow
├── firestore.rules                  # Source of truth for Cloud Firestore rules
├── package.json                     # NPM packages & scripts
├── playwright.config.ts             # E2E test runner configuration
├── tailwind.config.ts               # Design system & color tokens
├── src/
│   ├── app/                         # Next.js App Router routes & API endpoints
│   ├── components/                  # UI components
│   │   ├── auth/                    # AuthGate & sign-in forms
│   │   ├── checkin/                 # Check-in drawers & forms
│   │   ├── dashboard/               # Stats cards & ring widgets
│   │   ├── exercise/                # Exercise pickers & cards
│   │   ├── money/                   # Portfolio, Net Worth, & Cash Flow cards
│   │   ├── nori/                    # Nori chat UI & message bubbles
│   │   ├── program/                 # Routine & workout program builders
│   │   ├── todos/                   # Task lists & habit components
│   │   ├── ui/                      # Base UI elements (CompassLoader, Sheet, Dialog)
│   │   └── workout/                 # Active workout logger & set rows
│   └── lib/                         # Core logic, services & repositories
│       ├── auth/                    # Auth context & Firebase auth hooks
│       ├── db/                      # Firestore converters, paths, seeders & types
│       ├── firebase.ts              # Firebase initialization & singleton exports
│       ├── money/                   # Net worth calculation logic
│       ├── nori/                    # Nori system prompt & tool definitions
│       ├── pr.ts                    # e1RM & PR calculation utilities
│       ├── routines/                # Routine completion & scheduling logic
│       └── utils.ts                 # Classname utility helpers (`cn`)
├── tests/
│   ├── firestore-rules.test.ts      # Unit tests for security rules
│   └── e2e/                         # Playwright end-to-end spec files
└── scripts/                         # Icon generation & data import scripts
```

---

## 9. Developer Workflows & Verification Commands

### 9.1 Type Checking
To run strict TypeScript verification across the entire project:
```bash
./node_modules/.bin/tsc --noEmit
# OR via npm script:
npm run typecheck
```

### 9.2 Linting
To check ESLint rules:
```bash
npm run lint
```

### 9.3 Production Build Verification
To test local production compilation:
```bash
npm run build
```

### 9.4 E2E Testing with Playwright
To run Playwright automated UI tests:
```bash
npm run test:e2e
```

### 9.5 Deploying Firestore Security Rules
To deploy updated security rules directly to Firebase:
```bash
npx firebase deploy --only firestore:rules
```

---

## 10. Cheat Sheet for AI Assistants

When extending or editing this repository:
1. **Never break stored canonical units**: Weight is ALWAYS `kg`, volume/water is ALWAYS `ml`, macros are ALWAYS `g`, monetary values are ALWAYS minor units (cents).
2. **Never break `localDate`**: Always calculate date strings as `YYYY-MM-DD` in the user's timezone.
3. **Keep `firestore.rules` in sync**: If adding a new field or subcollection to `src/lib/db/types.ts`, update `firestore.rules` and run `npm run typecheck` to guarantee compatibility.
4. **Tool-calling pattern in Nori**: Read actions run directly on client; write actions MUST trigger a confirmation dialog.
