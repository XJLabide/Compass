# Keep Apple Health import PWA-only

**Status:** Accepted

Compass Fitness will remain a PWA; a native iPhone companion will not be deployed. The PWA cannot call HealthKit directly. Before implementing Apple Health imports, validate a user-triggered handoff that can export only the workout fields Compass needs, such as an Apple Shortcut that produces an uploadable file.

Do not present automatic or background Apple Watch sync as available from the PWA. Keep HealthKit UUID deduplication, source provenance, distinct record identity, linking, and owner-only storage as requirements for any supported import path. If a reliable PWA-only handoff cannot provide the required fields, revisit the product scope with the owner before choosing another platform.
