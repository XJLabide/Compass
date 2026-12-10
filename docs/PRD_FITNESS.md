# PRD: Fitness

**Status:** PWA-first product direction confirmed; Phase 1 implementation in progress
**Owner:** Xander
**Last updated:** 2026-12-09

## Purpose and usage

Compass Fitness is a private, single-user training home optimized first for Xander's iPhone PWA and Apple Watch routine. Opening Fitness should make the next workout easy to start or resume without limiting the user to lifting: strength training, running, and sports all belong here. The interface should also make recent work and longer-term progress understandable through its own compact dashboard.

The first version serves Xander's routine. Broader support for other lifters can follow after that workflow is reliable.

## Fitness home and progress

- Put the next available workout and a resume action within easy reach. A freestyle workout is also available.
- Show a week map containing planned, in-progress, and completed activity as distinct states. A missed planned day does not skip a rotation session or count as failure.
- Let the user navigate backward and forward by week; keep the selected week in the URL. Starting a planned workout from a past week gives the session that day’s local date while retaining its real creation/start timestamps.
- For a completed session that is under 48 hours old and assigned to the wrong day, offer a one-tap correction to the current local date. Preserve the original assigned date in history.
- Include a mini dashboard on the Fitness home: completed session count, active time, and an activity breakdown for the current week, plus a four-week trend. Longer ranges can be available on demand.
- Show strength progress through recent working sets and PRs for individual exercises; total lifting volume is secondary. Running details show distance and pace trends. Sports details show sessions and time by sport; heart rate is session information, not a composite performance score.
- Offer separate optional weekly targets for lifting sessions, running distance, and sports time. Do not assume a target on the user's behalf.
- Count completed manual and imported sessions once. Do not count discarded or unfinished sessions as completed activity.
- Keep Fitness usable when Nutrition setup is incomplete. Reminders are off unless the user opts in.

## Strength training

- Support a planned, rotation-based program and freestyle workouts. Calendar dates are optional plans; the next rotation session remains available when a planned day is missed.
- Let the user start from a template or build a custom rotation, exercise list, sets, and targets.
- During a session, allow exercise swaps, added sets, and other changes. The user chooses whether a change applies only to the current session or is saved to the future program.
- Optimize for logging immediately after a set: weight and reps are the core input, with prior values ready to reuse. Rest timers and effort ratings are optional.
- Preserve an interrupted session and ask the user to finish or discard it. Do not silently mark a stale session complete.
- Support offline creation of new sets on the iPhone. A set appears saved immediately with a pending-sync state, and new appends merge by stable set identity on reconnect. Editing or deleting a logged set requires an internet connection. Avoid a multi-choice conflict flow in the single-user PWA first release; reject a concurrent edit to a changed set with a clear message. If the original session was finished elsewhere, offer to preserve queued sets in a new workout.
- Watch measurements may inform trends but never automatically alter the lifting program.

## Running and sports

- A completed Apple Watch run should appear in Compass automatically once integration is available. Manual run logging remains available. Show distance, elapsed time, average pace, available heart-rate data, and splits when available. GPS route maps are outside the initial scope.
- Make sports quick to log. A sports record can include sport, duration, available average and peak BPM, available energy burned, and optional match result, score, and notes.
- Permit a custom sport name even when Apple Health provides a broader workout category.
- Allow the user to correct an imported workout's sport classification and add notes in Compass without changing the original Apple Health record.

## Apple Health and Apple Watch integration

The PWA is the only planned Compass client; a native Compass iPhone app will not be deployed. Conduit Health Sync is the approved Apple Health bridge. It sends a versioned JSON envelope over HTTPS with a per-owner Bearer token. The receiver accepts Workouts, Step Count, Heart Rate, and Resting Heart Rate; it filters workouts and heart-rate samples to Apple Watch sources and combines Apple Watch plus iPhone step samples with a Watch-first fallback. Other Health data types are ignored, and Conduit Workout Routes stay disabled. Because Conduit sends raw source samples rather than the Health app's configured source priority, the combined step total can differ from a customized Health total. See [Conduit's webhook receiver guide](https://github.com/noebrito/conduit/blob/main/docs/webhook/README.md), [payload contract](https://github.com/noebrito/conduit/blob/main/docs/webhook/PAYLOADS.md), and [HTTP contract](https://github.com/noebrito/conduit/blob/main/docs/webhook/HTTP_CONTRACT.md).

- The first integration imports completed workouts recorded by Apple Watch, not every third-party app writing to Apple Health. It imports workouts recorded after token creation; earlier history is ignored, including when Conduit sends a manual history import.
- Import workout type, time, duration, and available distance, energy, and heart-rate summaries. The Hub also shows daily combined steps, average Watch heart rate, and resting Watch heart rate when those samples are available. Sleep and GPS route maps are deferred.
- Imported workouts sync to the private Compass account and contribute to the week map, dashboard, and activity-specific trends.
- Conduit delivery may be delayed by iOS. Show the last accepted delivery and errors; offer the user's Conduit Shortcuts action for on-demand sync. Watch measurements become available after a Watch workout is saved; live Watch BPM in the PWA is outside the initial scope.
- Preserve an imported Apple Health workout as its own record identified by `HKWorkout.uuid`. When it corresponds to a separate Compass session, store a relationship linking the two records; do not collapse their identities. Deduplicate repeated imports by HealthKit UUID. Compass owns its set log, reps, and notes; the Watch workout supplies its available measurements. An arriving Watch record does not automatically finish an open Compass session.
- Match clear duplicates automatically. If a match is uncertain, ask the user to link or keep the records separate. Never silently double-count or discard a record.
- Preserve Compass-entered sets and notes if the Apple Health workout is edited or deleted. Conduit represents edits as a deleted old UUID and a new sample; tombstone the old import and handle the replacement as its own HealthKit identity. Keep the Apple Health source identifiable on each imported record.

## Delivery order

1. **First release — iPhone PWA:** Strength, running, and sports flows; rotation and freestyle; reliable append-only offline set logging; explicit session lifecycle; navigable week map; mini dashboard; optional goals; and Fitness independent of Nutrition setup.
2. **Phase 2 — Conduit Health Sync:** Use its delayed background delivery and on-demand Shortcuts action. Preserve source labels, HealthKit UUID deduplication, linked-but-distinct Compass sessions, tombstones, and activity-specific measurements.

## Data privacy

Fitness records, including heart-rate data, stay in the owner's private Compass account. Firebase is the service used to sync records for the app. Conduit Health Sync is the owner-approved Apple Health bridge. Do not add analytics, public sharing, or another third-party data transfer path for Fitness without asking first.

## Implementation checklist

Work through these steps in order. Check implementation steps as their behavior lands in code; Step 9 is the separate installed-iPhone acceptance pass. Existing functionality should be extended where possible rather than rebuilt.

### Phase 1 — iPhone PWA

- [x] **Step 1 — Reconcile the existing Fitness behavior with this PRD.** Inventory the current session schema, strength rotation, run and sports loggers, weekly calculations, setup gate, and offline persistence. Record the specific gaps and data migrations needed before changing session behavior. In particular, resolve the current stale-session auto-finalization, fixed lifting and running targets, and Nutrition setup gate against the decisions above.
- [x] **Step 2 — Finish the strength program model.** Keep the existing template/custom program editor and rotation; add freestyle starts, past planned-day starts, and a full-plan choice between this workout and future workouts.
- [x] **Step 3 — Make live set logging fast and explicit.** Retain previous-value prefill, optional effort and rest details, in-session exercise and set changes, explicit finish/discard, and resume without a timer that auto-completes the session.
- [x] **Step 4 — Make lifting reliable offline.** Save new sets locally on iPhone, show pending and failed sync states, and merge new appends by stable identity when connected. Require a connection for editing or deleting an existing set. If the original session finished elsewhere, offer to preserve queued sets in a new workout.
- [x] **Step 5 — Complete manual running and sports logs.** Keep quick logging, add manual sports BPM and custom sport names, and allow run/sports details to be edited without Watch data.
- [x] **Step 6 — Build the week map from one activity model.** Show planned, in-progress, and completed sessions separately across lifting, running, and sports. Navigate weeks, keep the selected week in the URL, start a past planned workout on its assigned date, and correct a recent wrong date while preserving its original date.
- [x] **Step 7 — Build the Fitness mini dashboard and trends.** Show current-week completed sessions, active time, activity breakdown, and a four-week trend. Keep exercise progress and PRs in Strength, pace and distance in Running, and time by sport in Sports.
- [x] **Step 8 — Make goals optional and remove setup coupling.** Persist independent optional weekly lifting, running, and sports targets with no assumed goals. Fitness no longer depends on Nutrition setup; reminders remain opt-in.
- [ ] **Step 9 — Verify the PWA on an iPhone.** Walk through a planned lift, freestyle lift, offline set logging and recovery, manual run, sports log, week map, and dashboard at mobile size. Confirm the same session is never counted twice and that errors and pending sync are visible.

### Phase 2 — Conduit Health Sync

- [ ] **Step 10 — Verify live Conduit delivery.** Return 2xx for the batch-less Test Connection probe, then inspect real Watch Workout, Step Count, Heart Rate, and Resting Heart Rate deliveries. Confirm sample UUIDs, Apple Watch/iPhone source fields, Watch-first step merging, and deletion behavior. The documented v1 fixtures define the contract, but the owner's actual samples still need an iPhone delivery.
- [x] **Step 11 — Secure the receiver.** Issue one revocable high-entropy token per Compass owner, store only its SHA-256 hash, accept it only in the Bearer header, and keep credential and raw heart-rate collections server-only.
- [x] **Step 12 — Import and deduplicate workouts and daily Health metrics.** Accept v1 Workouts, Step Count, Heart Rate, and Resting Heart Rate batches. Filter workouts and heart-rate samples to Apple Watch; combine Apple Watch and iPhone steps with a Watch-first overlap policy. Use sample UUIDs for idempotency.
- [x] **Step 13 — Preserve edits, links, and privacy.** Apply deletedUuids tombstones idempotently, preserve Compass sets/notes, keep linked records distinct, ask about uncertain workout matches, and drop routes, sleep, nutrition, and unrelated Health types.
- [ ] **Step 14 — Verify delayed and on-demand sync.** Use Conduit's Test Connection, then deliver a Watch lift, run, sport, steps, and heart-rate samples. Confirm workouts appear once in the right local week, daily metrics are source-filtered, and steps do not double-count overlapping Watch/iPhone intervals. Manually sync after a delay; test an edit/delete tombstone, a duplicate retry, a manual link decision, token rotation, and revocation.

The receiver, owner-only token controls, workout and daily-metric deduplication, Apple source filters, link flow, and tombstones are implemented. Phase 2 still needs a live iPhone delivery of Watch workouts and Health metrics to confirm the actual device sources and metric totals on the production host.

### Step 1 audit — 2026-12-09

- The program editor, templates, rotation selection, per-session exercise overrides, set edits, prefilled values, PR calculation, run logger, and sports logger already exist. Extend these paths; do not create parallel session stores.
- Starting strength currently requires an active day and a nonempty rotation. There is no freestyle start. Run and sports logging also require an active day.
- `checkAndAutoFinalize` marks a session complete after 24 hours, contrary to explicit finish/discard. Resume and discard actions already exist.
- Firestore persistent local cache is enabled outside emulator mode. New set appends queue locally with a pending-sync state; editing and deleting sets require an internet connection. If the originating session has already finished elsewhere, queued sets can be saved into a separate recovered workout. Installed-iPhone-PWA offline behavior remains to be verified.
- The Fitness hub's seven-day summary and activity totals include non-discarded in-progress sessions; running and sports summaries have the same status issue. The strength landing has a separate Sunday-anchored weekly calculation. Replace these with one local-date, completed-only definition before showing shared dashboard totals.
- The strength landing assumes four weekly sessions, and Running assumes 20 km. Targets need optional persisted values with no default goal presented as user intent.
- The global onboarding wizard waits for Nutrition setup, blocking Fitness. Separate the profile gate from Nutrition completion.
- Existing `SessionDoc` records may omit `activityType` or `status`; interpret those legacy records as completed strength sessions where appropriate. New goal and planning fields should be optional, so existing Firestore documents need no eager rewrite. Update security rules for any new fields and transitions.

## Initial boundaries

Live Watch BPM streaming, GPS route maps, sleep imports, automatic program changes, and social features are deferred. The approved product behavior is separate from the visual design exploration; this document does not lock a screen layout or visual style.

## Success check

After four weeks of personal use, Xander can log each lifting session without friction and trust that Watch runs and sports appear once, in the correct week, with useful activity-specific trends. Offline sets remain intact and any sync or matching problem is visible and recoverable.
