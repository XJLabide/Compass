# Keep Apple Health import PWA-only

**Status:** Superseded by [ADR 0012](0012-conduit-health-sync-webhook.md)

Compass Fitness will remain a PWA; a native iPhone companion will not be deployed. The PWA cannot call HealthKit directly. The initial candidate was an Apple Shortcut that exported workout data for upload.

Do not present automatic or background Apple Watch sync as available from the PWA alone. Keep HealthKit UUID deduplication, source provenance, distinct record identity, linking, and owner-only storage as requirements for any supported import path.
