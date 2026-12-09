# Use Conduit Health Sync as the PWA HealthKit bridge

**Status:** Accepted

Compass Fitness remains a PWA. Conduit Health Sync is the Apple Health bridge; no native Compass app will be built or deployed. Conduit sends a v1 JSON envelope over HTTPS with an owner-scoped Bearer token. The token is random, shown once, revocable by rotation, and stored only as a SHA-256 hash. Credential records and raw heart-rate samples are server-only in Firestore.

The receiver accepts HKWorkoutTypeIdentifier and HKQuantityTypeIdentifierHeartRate batches only. It imports workouts only when the source bundle is Apple and the product type identifies Apple Watch hardware. Workout identity is sample.uuid; retries upsert by that stable UUID. deletedUuids are per-type tombstones; edits can arrive as a tombstone for the old UUID plus a new workout sample. Tombstones preserve Compass sets, notes, and the separate record relationship.

Conduit's Test Connection probe has a valid v1 envelope with no batches field and must receive a 2xx response. All writes must be durable before returning 2xx. Return 5xx for transient storage failures so Conduit retries; return 401/403 only for invalid credentials; return 4xx for malformed or unsupported payload contracts. The request body is never logged.

Only Workouts and Heart Rate are used. Workout Routes, steps, sleep, nutrition, and unrelated Health categories are not stored. Delivery timing is controlled by iOS; the PWA shows last delivery and errors, and the owner can trigger Conduit Sync Now or its Shortcuts action.

Implementation is not considered verified until a live iPhone delivery confirms Apple Watch source metadata, stable workout identity, and actual deletion behavior.
